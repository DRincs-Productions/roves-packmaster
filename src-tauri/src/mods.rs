//! The "Mods & DLC" screen: `roves mod create|check|pack|dev` through the roves-cli sidecar
//! (`roves_cli.rs`). `create`, `check` and `pack` run to completion and return their result;
//! `dev` runs the packaged game with the add-on folder loaded until the game closes, so it is
//! spawned in the background (one at a time) and reported with a `mod-dev-exit` event.

use std::ffi::OsString;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};

use crate::roves_cli::{self, Output};

/// The `roves mod create` form.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRequest {
    /// `mod` | `dlc`.
    pub kind: String,
    /// Mod: an unzipped package of the game; DLC: the game's source project.
    pub game: String,
    pub id: String,
    pub name: String,
    pub description: String,
    pub author: String,
    /// The new project folder; `None` leaves it to the CLI (a DLC goes in
    /// `<game>/dlc-src/<id>`).
    pub dir: Option<String>,
    pub git: bool,
    pub install: bool,
}

/// `roves mod check --json`.
#[derive(Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub id: String,
    pub kind: String,
    pub version: String,
    pub compatible: bool,
    pub problems: Vec<String>,
    /// Checked only by the player (required add-ons, Steam ownership).
    #[serde(default)]
    pub not_checked: Vec<String>,
}

/// `roves mod pack --json`.
#[derive(Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PackResult {
    pub path: PathBuf,
    pub id: String,
    pub kind: String,
    pub version: String,
    pub files: u64,
    pub sha256: String,
    /// DLC only: the game project's `roves-dlc.json` it was registered in.
    #[serde(default)]
    pub registered: Option<PathBuf>,
}

fn non_empty(value: &str) -> Option<&str> {
    let value = value.trim();
    (!value.is_empty()).then_some(value)
}

pub fn create_args(request: &CreateRequest) -> Vec<OsString> {
    let mut args: Vec<OsString> = vec!["mod".into(), "create".into()];
    if let Some(dir) = request.dir.as_deref().and_then(non_empty) {
        args.push(dir.into());
    }
    let mut push = |flag: &str, value: &str| {
        args.push(flag.into());
        args.push(value.into());
    };
    push("--kind", &request.kind);
    push("--game", request.game.trim());
    push("--id", request.id.trim());
    for (flag, value) in
        [("--name", &request.name), ("--description", &request.description), ("--author", &request.author)]
    {
        if let Some(value) = non_empty(value) {
            push(flag, value);
        }
    }
    if request.install {
        args.push("--install".into());
    }
    if request.git {
        args.push("--git".into());
    }
    args.push("-y".into());
    args
}

pub fn check_args(addon: &str, game: &str) -> Vec<OsString> {
    ["mod", "check", addon, "--game", game, "--json"].into_iter().map(OsString::from).collect()
}

pub fn pack_args(dir: &str, out_dir: &str, project_dir: Option<&str>) -> Vec<OsString> {
    let mut args: Vec<OsString> =
        ["mod", "pack", dir, "--out-dir", out_dir, "--json"].into_iter().map(OsString::from).collect();
    if let Some(project_dir) = project_dir.and_then(non_empty) {
        args.push("--project-dir".into());
        args.push(project_dir.into());
    }
    args
}

pub fn dev_args(dir: &str, game: &str) -> Vec<OsString> {
    ["mod", "dev", dir, "--game", game].into_iter().map(OsString::from).collect()
}

/// `mod create` prints the created folder as its last stdout line.
pub fn parse_created_dir(output: &Output) -> Result<String, String> {
    if !output.success {
        return Err(output.failure());
    }
    output
        .stdout
        .lines()
        .rev()
        .map(str::trim)
        .find(|line| !line.is_empty())
        .map(str::to_string)
        .ok_or_else(|| "roves-cli did not print the created folder".to_string())
}

/// `mod check` prints its JSON result also when the add-on is incompatible (exit code 1).
pub fn parse_check(output: &Output) -> Result<CheckResult, String> {
    match serde_json::from_str(output.stdout.trim()) {
        Ok(result) => Ok(result),
        Err(_) if !output.success => Err(output.failure()),
        Err(e) => Err(format!("unexpected roves-cli output: {e}")),
    }
}

pub fn parse_pack(output: &Output) -> Result<PackResult, String> {
    if !output.success {
        return Err(output.failure());
    }
    serde_json::from_str(output.stdout.trim()).map_err(|e| format!("unexpected roves-cli output: {e}"))
}

async fn run(args: Vec<OsString>) -> Result<Output, String> {
    roves_cli::run_with(&roves_cli::sidecar_path()?, args, None, |_, _| {}).await
}

#[tauri::command]
pub async fn mod_create(request: CreateRequest) -> Result<String, String> {
    parse_created_dir(&run(create_args(&request)).await?)
}

#[tauri::command]
pub async fn mod_check(addon: String, game: String) -> Result<CheckResult, String> {
    parse_check(&run(check_args(&addon, &game)).await?)
}

#[tauri::command]
pub async fn mod_pack(dir: String, out_dir: String, project_dir: Option<String>) -> Result<PackResult, String> {
    parse_pack(&run(pack_args(&dir, &out_dir, project_dir.as_deref())).await?)
}

/// The process id of the running `roves mod dev`, if any.
#[derive(Default)]
pub struct DevState(Mutex<Option<u32>>);

/// Sent when `roves mod dev` ends: `error` is `None` when the game was closed or Stop was
/// pressed.
#[derive(Clone, Serialize)]
struct DevExit {
    error: Option<String>,
}

/// Lines of the game's stderr kept for the failure message.
const DEV_LOG_LINES: usize = 200;

#[tauri::command]
pub async fn mod_dev_start(app: AppHandle, dir: String, game: String) -> Result<(), String> {
    stop_dev(&app);
    let sidecar = roves_cli::sidecar_path()?;
    let mut command = roves_cli::command(&sidecar);
    command
        .args(dev_args(&dir, &game))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    // Its own process group, so Stop also ends the game it started.
    #[cfg(unix)]
    command.process_group(0);
    let mut child = command.spawn().map_err(|e| format!("running {}: {e}", sidecar.display()))?;
    let pid = child.id().ok_or("roves mod dev exited at once")?;
    *app.state::<DevState>().0.lock().unwrap() = Some(pid);
    let stderr = child.stderr.take().ok_or("no stderr")?;
    tauri::async_runtime::spawn(async move {
        let mut log: Vec<String> = Vec::new();
        let mut lines = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            eprintln!("roves: {line}");
            if log.len() == DEV_LOG_LINES {
                log.remove(0);
            }
            log.push(line);
        }
        let status = child.wait().await;
        // Still registered: it ended by itself (Stop clears the state first).
        let ended_by_itself = {
            let state = app.state::<DevState>();
            let mut running = state.0.lock().unwrap();
            let current = *running == Some(pid);
            if current {
                *running = None;
            }
            current
        };
        let error = match status {
            Ok(status) if !status.success() && ended_by_itself => {
                Some(roves_cli::failure_message(&log, &status.to_string()))
            },
            Ok(_) => None,
            Err(e) => Some(e.to_string()),
        };
        let _ = app.emit("mod-dev-exit", DevExit { error });
    });
    Ok(())
}

#[tauri::command]
pub fn mod_dev_stop(app: AppHandle) {
    stop_dev(&app);
}

/// Ends the running `roves mod dev` and the game it started (the whole process tree).
pub fn stop_dev(app: &AppHandle) {
    let Some(pid) = app.state::<DevState>().0.lock().unwrap().take() else {
        return;
    };
    let pid = pid.to_string();
    #[cfg(windows)]
    let result = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("taskkill")
            .args(["/PID", &pid, "/T", "/F"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(0x0800_0000)
            .status()
    };
    #[cfg(unix)]
    let result = std::process::Command::new("kill")
        .args(["-TERM", "--", &format!("-{pid}")])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    if let Err(e) = result {
        eprintln!("stopping roves mod dev ({pid}): {e}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn strings(args: Vec<OsString>) -> Vec<String> {
        args.into_iter().map(|a| a.to_string_lossy().into_owned()).collect()
    }

    fn output(success: bool, stdout: &str, log: &[&str]) -> Output {
        Output {
            success,
            status: if success { "exit code: 0" } else { "exit code: 1" }.into(),
            stdout: stdout.into(),
            log: log.iter().map(|line| line.to_string()).collect(),
        }
    }

    fn create_request() -> CreateRequest {
        CreateRequest {
            kind: "mod".into(),
            game: "C:/games/my_game".into(),
            id: "new-ending".into(),
            name: "New ending".into(),
            description: String::new(),
            author: "  ".into(),
            dir: Some("C:/mods/new-ending".into()),
            git: false,
            install: false,
        }
    }

    #[test]
    fn create_arguments() {
        assert_eq!(
            strings(create_args(&create_request())),
            [
                "mod",
                "create",
                "C:/mods/new-ending",
                "--kind",
                "mod",
                "--game",
                "C:/games/my_game",
                "--id",
                "new-ending",
                "--name",
                "New ending",
                "-y"
            ]
        );
        let dlc = CreateRequest {
            kind: "dlc".into(),
            description: "An extra ending.".into(),
            author: "Me".into(),
            dir: None,
            git: true,
            install: true,
            ..create_request()
        };
        assert_eq!(
            strings(create_args(&dlc)),
            [
                "mod",
                "create",
                "--kind",
                "dlc",
                "--game",
                "C:/games/my_game",
                "--id",
                "new-ending",
                "--name",
                "New ending",
                "--description",
                "An extra ending.",
                "--author",
                "Me",
                "--install",
                "--git",
                "-y"
            ]
        );
    }

    #[test]
    fn check_pack_and_dev_arguments() {
        assert_eq!(strings(check_args("m", "g")), ["mod", "check", "m", "--game", "g", "--json"]);
        assert_eq!(strings(pack_args("m", "o", None)), ["mod", "pack", "m", "--out-dir", "o", "--json"]);
        assert_eq!(strings(pack_args("m", "o", Some(" "))), ["mod", "pack", "m", "--out-dir", "o", "--json"]);
        assert_eq!(
            strings(pack_args("m", "o", Some("game"))),
            ["mod", "pack", "m", "--out-dir", "o", "--json", "--project-dir", "game"]
        );
        assert_eq!(strings(dev_args("m", "g")), ["mod", "dev", "m", "--game", "g"]);
    }

    #[test]
    fn created_folder_is_the_last_stdout_line() {
        assert_eq!(parse_created_dir(&output(true, "/mods/new-ending\n", &[])).unwrap(), "/mods/new-ending");
        let failed = output(false, "", &["roves: error: --game is required without a terminal (or drop --yes)"]);
        assert_eq!(parse_created_dir(&failed).unwrap_err(), "--game is required without a terminal (or drop --yes)");
        assert!(parse_created_dir(&output(true, "\n", &[])).is_err());
    }

    #[test]
    fn check_results_are_read_also_when_incompatible() {
        let stdout = r#"{"id":"@me/new-ending","kind":"mod","version":"1.0.0","compatible":false,
            "problems":["made for the game other, not mygame"],"notChecked":["required add-ons"]}"#;
        let result = parse_check(&output(false, stdout, &[])).unwrap();
        assert!(!result.compatible);
        assert_eq!(result.problems, ["made for the game other, not mygame"]);
        assert_eq!(result.not_checked, ["required add-ons"]);
        let failed = output(false, "", &["roves: error: x is not an unzipped Roves package"]);
        assert_eq!(parse_check(&failed).unwrap_err(), "x is not an unzipped Roves package");
        assert!(parse_check(&output(true, "nope", &[])).is_err());
    }

    #[test]
    fn pack_results_are_read() {
        let stdout = r#"{"path":"/o/new-ending.rovesmod","id":"new-ending","kind":"dlc","version":"1.0.0",
            "files":4,"sha256":"ab","registered":"/game/roves-dlc.json"}"#;
        let result = parse_pack(&output(true, stdout, &[])).unwrap();
        assert_eq!(result.path, PathBuf::from("/o/new-ending.rovesmod"));
        assert_eq!(result.registered, Some(PathBuf::from("/game/roves-dlc.json")));
        let mod_result = parse_pack(&output(
            true,
            r#"{"path":"/o/m-1.0.0.rovesmod","id":"m","kind":"mod","version":"1.0.0","files":1,"sha256":"cd"}"#,
            &[],
        ))
        .unwrap();
        assert_eq!(mod_result.registered, None);
        assert!(parse_pack(&output(false, "", &["roves: error: no package.json"])).is_err());
    }
}
