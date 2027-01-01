# Roves Packmaster

The desktop outputs are built from the engine's **CEF players** (engine v0.9.0 and later).
The frontend and Rust packager read the same `src/lib/shell-version.txt` pin; the displayed
version and downloaded release cannot drift through separate version constants. The pin is
the patch range v0.10.x: Packmaster uses the newest published v0.10.N player, so player fixes
arrive without a new Packmaster release (v0.9.0 was the first CEF player release; v0.7.15 and
older are Servo shells with a different layout). The roves-cli sidecar is pinned to 0.10.0
(`src/lib/roves-cli-version.txt`).

A desktop GUI for packaging a web-built game into [Roves](https://github.com/DRincs-Productions/roves)
distributions — portable packages and installers for Windows, macOS, and Linux — without needing Rust or
Python installed. Point it at your game's built output, choose what to generate, and it
produces the releases for you.

Built with [Tauri](https://tauri.app/) (Rust + a native webview) so Packmaster itself
ships as a single, ordinary desktop app: the *user running Packmaster* never needs a Rust
or Python toolchain. Real bundling never shells out to `mach`/Python either — it downloads
the engine's own prebuilt, versioned player package (`roves_shell_<platform>.zip`, see the
engine repo's [README](../README.md)) instead of compiling one, and adds your game to it.
That packaging is [`@drincs/roves-cli`](https://github.com/DRincs-Productions/roves-cli), the
same code the roves-action GitHub Action runs, bundled with Packmaster as a standalone
executable (a Tauri sidecar: no Node.js needed either; see `src-tauri/src/roves_cli.rs` and
`src-tauri/src/bundle.rs`). Building *Packmaster itself* is the only place a Rust toolchain
is still needed — see "Development" below, or grab a build from this repo's own [rolling
test release](https://github.com/DRincs-Productions/roves-packmaster/releases/tag/test) instead.

## Status

Real, not a mock: "Generate release" actually downloads the targeted engine release's player
package (`src/lib/shell-version.ts`'s `TARGET_SHELL_VERSION`), puts your build in it, and
writes a real, runnable release to disk. Installers (`.msi`/`.dmg`/`.deb`) are real too
(`src-tauri/src/installer.rs`, porting the engine's own WiX/`hdiutil`/`dpkg-deb` logic to
Rust) — but unlike the portable path, each one only works when Packmaster itself is running
on its matching OS *and* that OS's native tool is already installed (WiX on Windows,
`hdiutil` on macOS — built in, `dpkg-deb` on Linux); Packmaster shows a real, live check for
this per platform rather than assuming. Steam is real too: toggling it on (and entering your
Steam App ID) downloads the engine's Steam player package (`roves_shell_<platform>_steam.zip`)
instead of the plain one, and writes a `steam_appid.txt` next to the packaged executable
(`Contents/MacOS/` inside the macOS app), with its own live availability check per platform,
same as the portable/installable paths above.

### Desktop packages (CEF players)

| Platform | Engine asset | Your game goes to | Window icon | Executable/bundle icon |
| --- | --- | --- | --- | --- |
| Windows | `roves_shell_windows[_steam\|_mcp].zip` | `game\` next to `play.exe` | `icon.png` next to `play.exe` | `play.exe` icon resource |
| macOS (arm64) | `roves_shell_macos[_steam\|_mcp].zip` | `<name>.app/Contents/Resources/game/` | `Contents/Resources/icon.png` | the `CFBundleIconFile` `.icns` |
| Linux (x64) | `roves_shell_linux[_steam\|_mcp].zip` | `game/` next to the executable | `icon.png` next to the executable | — (no `.desktop` entry) |

- The engine files are copied unchanged, entry by entry, so executable modes, the setuid
  `chrome-sandbox` mode and any symlink survive whichever OS Packmaster runs on. Extracting
  the Linux zip as a normal user still drops the setuid bit and root owner: on hosts that
  restrict unprivileged user namespaces players must re-apply
  `sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox` (the `.deb` installs
  it that way already).
- The Windows package is checked against its own `SHA256SUMS.txt` (every file, hidden ones
  included) and gets a regenerated one; macOS/Linux packages are checked for the files the
  engine documents (and the Steam library exactly in the Steam variant).
- **Project icon**: the Release info icon, else your build's `icon.png`, else the largest frame
  of its `icon.ico`/`favicon.ico`; with none, the Roves icon is used (`roves.ico` from the
  Windows package for `play.exe`). The `.ico`, the macOS `.icns` and the `play.exe` icon
  resource are all produced by the bundled roves-cli, so Packmaster on any OS gives the same result. The
  sample game's icon is never carried over (the base `play.exe` carries it, so its main icon
  group is always replaced).
- **AI interaction (MCP, Advanced)**: off by default. When on, every desktop output is built
  from the engine's MCP-enabled package (`roves_shell_<platform>_mcp.zip`) and
  named `<name>_<platform>_mcp.zip`; an AI agent or IDE connected over MCP can then read the
  running game's state and console, run JavaScript in the page, click, press keys and type
  (needs Node.js 20+, see `mcp/README.md` in the package). The `mcp/` folder sits next to
  `game/`: next to `play.exe` on Windows, in `<name>.app/Contents/Resources/` on macOS, next
  to the executable on Linux. Any program running as your user account can control the game
  through the bridge. MCP is recommended for testing and can also be enabled in desktop releases. It can't be combined with Steam (no
  such engine package). When off, the package contains no `mcp/` folder.
- **Game content (Advanced)**: how the game is stored in `game/` (roves-cli `--content-layout`,
  `--compression-level`, `--max-archive-size`). *Archives* (default) packs it into
  `roves-content.json`, `code.pack` (all JS, CSS, HTML, JSON, WASM) and one archive per folder
  (`assets-images.pack`, `root.pack`) that the player memory-maps; *Loose files* copies the build. Compression 0 (default,
  fastest in game) to 9; largest archive 300 MB by default.
- **Precompiled effects (Advanced)**: off by default. On, roves-cli `--precompile-effects`
  writes `game/roves-effects.json` (the CSS effects of the build: blurs, shadows, gradients,
  masks, blend modes) and the Windows player prepares their GPU pipelines at every launch, so a
  game with heavy effects does not stutter the first time it draws them. It costs CPU time at
  every launch; turn it on only for a game that shows that stutter.
- **Loading screen (Advanced)**: empty by default (the Roves startup screen). A JS/TS file
  written with `defineSplash` from `@drincs/roves-api/splash` is passed as roves-cli
  `--splash`, which bundles it with its images into `game/roves-splash/`. Needs the game's
  `package.json` and player v0.10.1 or later.

## What it does

1. **Pick your build output.** Point Packmaster at the folder your bundler already
   produced (a Vite.js project's `dist/`, or the equivalent from any other bundler) —
   not your source code. Packmaster checks for an `index.html` there, and rejects a
   folder that still has its own `package.json` (a project's source root, not its built
   output — Vite ships an `index.html` at the source root too, so that check alone can't
   tell the two apart).
2. **Configure your release:**
   - **Release info** — game name and version, read from the build folder's parent
     `package.json` when present (the version always follows it fresh; the name is
     remembered per source folder otherwise) and editable either way. These name the
     generated files and packages.
   - **Portable** — a self-contained, double-click-to-run bundle per platform. Each
     platform shows a real, live check (a HEAD request against the targeted shell
     release's actual asset) for whether it's currently distributable, rather than
     assuming it always is.
   - **Installable** — a real `.msi`/`.dmg`/`.deb` per platform, each with its own live
     host-OS-and-tool availability check (see "Status" above).
   - **Advanced** — Steam (a toggle plus your Steam App ID — downloads the Steam player
     package and writes a `steam_appid.txt` next to the packaged executable; see "Status"
     above), AI interaction (the players' local MCP bridge, see "Desktop
     packages"), Game content (archives or loose files, compression, archive size),
     Precompiled effects, Loading screen and Mods
     and DLC (see below).
   - **Mobile (Android, experimental)** — builds a real, installable `.apk` alongside your
     desktop release, downloading a JRE and the Android SDK on first use (no NDK needed, no
     native/Rust compilation involved — the game runs on the system's own Android WebView) —
     no Android Studio needed either. Debug-signed by default; the same card can also
     generate or import a signing keystore to produce a real, release-signed `.apk`.
   - **Mobile (iOS, experimental)** — builds an unsigned iOS Simulator app, or, with an
     imported Apple Distribution certificate + provisioning profile, a real, signed `.ipa`.
     Only available when Packmaster itself is running on macOS with Xcode and
     [XcodeGen](https://github.com/yonaskolb/XcodeGen) installed — unlike Android, there's no
     way around this (Apple's own toolchain has no cross-platform equivalent). Unlike
     Android's keystore, the certificate/provisioning profile can't be generated locally —
     only imported, from your own Apple Developer Program account.
     See the
     [wiki](https://github.com/DRincs-Productions/roves-wiki/blob/main/content/docs/packmaster.mdx)
     for the current caveats (Windows Android support is new and unverified against a real
     device; iOS is untested end to end on a real macOS machine).
3. **Generate.** Downloads the player package (cached per version/asset after the first
   run), adds your build as its game, and shows real, per-step progress. Opens
   the folder the release was written to when done — a `release/` folder next to wherever
   Packmaster itself is running from (for the installed `.deb` or `.rpm`, detected through Tauri's
   bundle-type stamp, and whenever that folder can't be created: `Roves Packmaster/release`
   in the user's Documents folder, else home), containing
   one `<your-game-name>_<platform>.zip` per
   platform (`<name>/` inside on Windows/Linux, the `<name>.app` itself on macOS).

## Mods and DLC

Needs roves-cli 0.6 or later as the bundled sidecar and a player with mod support; see the
[wiki page "Mods and DLC"](https://github.com/DRincs-Productions/roves-wiki/blob/main/content/docs/integrations/mods-dlc.mdx)
for the concepts.

- **Game settings** (Configure, Advanced, "Mods and DLC"): *Allow mods* (on by default: the
  game's `package.json` `roves.mods` decides; off passes `roves bundle --no-mods`, official DLC
  still load), a list of **official DLC** shipped in `dlc/` next to the game (DLC project
  folders, packed and recorded first, or recorded `.rovesmod` files; one `--dlc` each), and an
  optional **game project folder** (`--project-dir`, the folder with the game's `package.json`;
  by default the nearest one above the build folder).
- **"Mods & DLC" screen** (the switch in the header, next to "Game"): **create** a TypeScript
  mod or DLC project (`roves mod create`; its **Game folder** is, for a mod, the unzipped
  Roves package of the game made with mod support — the folder with its executable, or the
  `.app` on macOS — and, for a DLC, the game's source project root with its `package.json`,
  not the build output; a created project opens at once), or **open** an add-on
  folder — like the Game screen, **Browse** picks it and **Continue** reads its `package.json`
  (the last folder opened is remembered across launches and is where the folder dialog
  starts). An opened add-on replaces the screen with its own workspace, headed by its name:
  its id, version, kind, game and cover, **check** against the game in its **Game folder**
  (the same unzipped, mod-enabled package or macOS `.app`; `roves mod check`), **pack** into a `.rovesmod` (`roves mod pack`; a DLC is also recorded
  in the game project's `roves-dlc.json`) and **try it in the game** (`roves mod dev`, stopped
  with Stop, with **Back**, when you leave the screen or when Packmaster closes). **Back**
  returns to the open/create landing.

Every screen shows the Roves icon and wordmark, and is available in nine languages
(English, Italian, Chinese, Japanese, Korean, Spanish, French, Russian, German) — see
`src/i18n/`. The header's Sun/Moon button switches between the default dark theme and a warm
light one; the choice is saved in local storage (desktop app and browser preview alike) and
applied before the first paint — see `src/lib/theme.ts`. Both themes share an angular
geometry: small, explicit radius tokens (2–6 px) on buttons, inputs, cards and tabs, near-square
switches and progress bars, and a twin diamond outline behind the mascot. The Game source
panel, the release generation panel (progress, success and error alike), the header's
Game/Mods switch and the language selector share one chamfered silhouette (large
top-left/bottom-right cuts, small opposite ones) with a vivid red-to-orange edge, a warm
molded surface and, on the two panels (`.hero-frame`/`.hero-frame-panel`), a thin inner
contour. The portable, installer and mobile platform selector cards reuse it as one shared
variant (`.cut-platform`, applied by `platformToggleClassName` in `platform-toggle.tsx`): vivid
edge when selected, muted when not, a hatched surface when disabled, a chamfered focus ring.
It is drawn by decorative CSS layers
behind the real controls, never by clipping them, so focus rings, hover/selected states and
the language list behave as usual — all in `src/index.css` (`--frame-*` theme tokens).

Screen changes use TanStack Router's `defaultViewTransition` (`src/main.tsx`): only the main
view (`packmaster-screen`) is captured, so the header stays live, and the new screen fades in
rising 4px in 160ms while the pointer passes through the overlay. Webviews without view
transitions navigate as usual and fade the newly mounted screen; the "Mods & DLC"
chooser/workspace swap uses the same enter. With reduced motion there is no animation. To
verify: switch Game/Mods in `bun run dev` (Chromium shows the view transition, the DevTools
Animations panel can slow it down) and again with "Emulate CSS prefers-reduced-motion: reduce".

## Development

The interface uses the Roves mascot and a warm, dark palette across packaging and mod tools.
Packmaster scaffolds mod and DLC projects without installing their dependencies.

Run `bun install --frozen-lockfile` and `bun run dev`, then open <http://localhost:1420/> to preview the
interface in a browser. **Browse** selects a demo build folder (`/preview/demo-game/dist`);
on "Mods & DLC" the add-on chooser selects a demo mod instead, whose `package.json` opens with
**Continue**, and every **Game folder** chooser selects the demo game root
(`/preview/demo-game`). Settings last
until you reload the tab (only the demo add-on folder is kept, in local storage), and the generation screen uses a simulated result. Use Tauri below for
real files, packaging, signing and mod operations.

```bash
bun install --frozen-lockfile
bun run sidecar     # downloads the pinned roves-cli sidecar (src/lib/roves-cli-version.txt)
bun run tauri dev
```

`bun run sidecar` puts the standalone roves-cli executable of the pinned release in
`src-tauri/binaries/roves-<target-triple>[.exe]` (Tauri `externalBin`; it is copied next to
Packmaster's executable). To try an unreleased CLI, build it in roves-cli
(`npm run build:sea`) and run `bun run sidecar -- --from <path to roves-<triple>.exe>`.

## Testing a build without compiling it yourself

`.github/workflows/test.yml` builds Packmaster (portable output — `--no-bundle` on
Windows/Linux, `--bundles app` on macOS; the Windows installer, the `.deb`, the `.rpm` and the DMG come only from
`release.yml`;
the portable folder holds `roves-packmaster[.exe]` and its `roves[.exe]` sidecar) on every
push for Windows (macOS and Linux on a manual run, and in every tagged release), and publishes it to a rolling, unversioned ["test"
release](https://github.com/DRincs-Productions/roves-packmaster/releases/tag/test) — its assets are
overwritten on every run, the same pattern the main engine repo's own `test.yml` uses. Grab
a build from there if you don't have (or don't want to set up) a local Rust/Tauri
toolchain.

## Real, versioned releases

Tagged `v<major>.<minor>.<patch>` releases (e.g.
[`v0.1.0`](https://github.com/DRincs-Productions/roves-packmaster/releases/tag/v0.1.0)) are built by
`.github/workflows/release.yml` and published to their own, stable [GitHub
Releases](https://github.com/DRincs-Productions/roves-packmaster/releases) page — unlike the rolling
"test" build above, these target a pinned engine shell version and never change once
published. Prefer one of these over the "test" build for anything other than trying out a
change that hasn't shipped yet.

Each release has stable asset names (the wiki's download buttons link them through
`/releases/latest/download/<name>`). The Windows and macOS assets are signed (see "Code
signing" below):

| Asset | What it is |
| --- | --- |
| `roves-packmaster_windows.exe` | Tauri NSIS installer, per user (no admin), into `%LOCALAPPDATA%\Roves Packmaster` |
| `roves-packmaster_windows.zip` | portable folder: `roves-packmaster.exe` + `roves.exe` |
| `roves-packmaster_ubuntu.deb` | Tauri deb: `/usr/bin/roves-packmaster`, the sidecar in `/usr/lib/roves-packmaster/roves`, desktop entry, WebKitGTK dependencies; built on Ubuntu 24.04 |
| `roves-packmaster_fedora.rpm` | Tauri rpm from the same build, same layout; requires `libwebkit2gtk-4.1.so.0()(64bit)` and `libgtk-3.so.0()(64bit)` (Fedora's `webkit2gtk4.1` and `gtk3`) |
| `roves-packmaster_linux.zip` | portable folder: `roves-packmaster` + `roves`; built on Ubuntu 24.04 (needs its glibc and WebKitGTK 4.1 or newer) |
| `roves-packmaster_macos.dmg` | Tauri disk image: `Roves Packmaster.app` (sidecar in `Contents/MacOS`) and an *Applications* link, Apple silicon |
| `roves-packmaster_macos.zip` | the same `Roves Packmaster.app`, zipped; kept so older links keep working |

The raw executable is never published alone: `roves_cli::sidecar_path` needs the pinned
sidecar. NSIS installs `externalBin` next to the main executable as `roves.exe`. The deb
and rpm do not: Tauri's Linux bundlers would put `externalBin` in `/usr/bin` as the generic
`roves`, colliding with a roves-cli the user installed, so the Linux release build merges
`src-tauri/tauri.linux-packages.conf.json` (no `externalBin`, the sidecar as a
`deb.files`/`rpm.files` entry in `/usr/lib/roves-packmaster/`, one shared config) and the
app, recognizing its deb or rpm install through Tauri's bundle-type stamp
(`tauri::utils::platform::bundle_type`, `roves_cli::installed_system_package`), runs that copy
and writes releases to the per-user folder.

Checked against the pinned Tauri sources (CLI 2.11.4 with tauri-bundler 2.9.4, tauri-utils
2.9.3, rpm crate 0.16.0): one `tauri build --bundles deb,rpm` stamps the main binary once per
package type (`__TAURI_BUNDLE_TYPE_VAR_DEB`/`_RPM`) and restores it between packages and
afterwards, so the portable zip carries no stamp; the rpm bundler installs `rpm.files` with
the source file's permissions (hence the `chmod +x` before the build), names the package
`roves-packmaster` (kebab-cased product name), and gets its WebKitGTK/GTK requirements as
soname provides from Tauri's CLI, not from our config. On macOS `--bundles app,dmg` makes the
DMG from the `.app` of the same run, which is also zipped; nothing is built twice.

`release.yml` checks the layouts before uploading — a silent install of the NSIS installer
into a scratch folder (both executables present, `roves.exe` identical to the pinned sidecar),
the `.deb`'s extracted contents (only `roves-packmaster` in `usr/bin`, the identical sidecar in
`usr/lib/roves-packmaster`, the deb stamp in the packaged binary and not in the portable one),
a real `dnf install` of the `.rpm` in a `fedora:latest` container (dependencies resolved, no
missing library in `ldd`, both files owned by the package and passing `rpm -V`, no
`/usr/bin/roves`, the sidecar reporting the pinned roves-cli version, the rpm stamp) and the
DMG mounted read-only with `hdiutil` (the app executable, the identical sidecar, the
*Applications* link) — and creates the release as a draft: the final `publish` job
makes it public (and latest) only once all seven assets are attached, so the wiki's
`latest` links never hit a release with missing downloads. Publish the Packmaster release
before deploying wiki changes that link new asset names.

A manual run of `release.yml` (*Run workflow*, `workflow_dispatch`) is a packaging dry run:
the same builds and checks on all three platforms, the packages kept as workflow artifacts;
it creates, uploads and publishes nothing. By default it is unsigned
(`packmaster-release-dry-run-<os>`, no credentials needed). With the **signed** input checked
it signs and verifies Windows and macOS exactly as a tag does
(`packmaster-release-signed-dry-run-<os>`); run it from `main`, the branch the signing
environment admits.

### Code signing

Publisher: **DRincs Productions**. Every tag signs the Windows and macOS assets, and a tag
whose signing configuration is missing fails in its build jobs, before the draft release is
published. Linux packages are not signed. Tooling is Tauri's own bundler (CLI 2.11.4,
tauri-bundler 2.9.4, checked against its sources) plus Microsoft's and Apple's official
tools; nothing is added to the app at runtime.

**Windows (Azure Artifact Signing, Public Trust).** `release.yml` installs SignTool
(`Microsoft.Windows.SDK.BuildTools` 10.0.28000.3231) and the Artifact Signing dlib
(`Microsoft.ArtifactSigning.Client` 1.0.151, .NET 10) from NuGet, signs in to Azure with
GitHub OIDC (`azure/login`, no client secret) and passes Microsoft's SignTool command
(`/fd SHA256 /tr http://timestamp.acs.microsoft.com /td SHA256 /dlib … /dmdf …`) to Tauri as
`bundle.windows.signCommand` through a generated `--config` file. Tauri then signs the
`roves.exe` sidecar in place in `src-tauri/binaries`, the NSIS plugin DLLs, the
`roves-packmaster.exe` it installs, the uninstaller and the setup exe. Tauri restores the
unsigned executable in `target/release` afterwards, so the workflow signs the portable copy
with the same command. Checks: a silent install, then `signtool verify /pa` and a valid,
timestamped signature whose signer name is `WINDOWS_SIGNING_PUBLISHER` on the setup exe, the
three installed executables and the two portable ones; the installed, portable and staged
sidecars identical, reporting the pinned roves-cli version. The sidecar's provenance is the
pinned roves-cli release download (`bun run sidecar`, which checks the version it reports),
signed in place by Tauri.
Artifact Signing certificates last three days, hence the mandatory timestamp. The signature
establishes the publisher; SmartScreen reputation is separate and can still warn about a new
or rarely downloaded file.

**macOS (Developer ID Application + notarization).** The build merges
`src-tauri/tauri.macos-signing.conf.json` (hardened runtime, `src-tauri/Entitlements.plist`)
and gives Tauri the certificate and the team API key through its environment variables:
Tauri imports the certificate into a temporary keychain, signs the sidecar, the executable and
`Roves Packmaster.app`, notarizes and staples the app with `notarytool`, builds the DMG from
that app and signs the DMG. Tauri applies the entitlements to every executable; the
`roves` sidecar is a Node.js single executable application and needs
`com.apple.security.cs.allow-jit` and `allow-unsigned-executable-memory` under the hardened
runtime (the runtime entitlements of Node's own build). Tauri does not notarize the DMG, so the
workflow submits it (`xcrun notarytool submit --wait`, failing unless `Accepted`) and staples
it. Checks: `codesign --verify --strict` (`--deep` for the app), the expected `Authority` and
`TeamIdentifier`, the hardened runtime on both executables, `stapler validate` and `spctl` on
the DMG and on the app both inside the DMG and inside the zip (made with `ditto`, the same
stapled app); the signed sidecar identical in the DMG and the zip and reporting the pinned
roves-cli version.

#### Provisioning (maintainers)

1. **GitHub environment.** `release` (*Settings → Environments*) is already provisioned, with
   deployment branches and tags restricted to the branch `main` and the tag rule `v*.*.*`.
   Keep every value below in this environment, never as repository-wide variables or
   secrets: only the Windows and macOS jobs of a signed run enter it.
2. **Azure Artifact Signing.** Create an Artifact Signing account and complete Public Trust
   identity validation for the legal entity *DRincs Productions* (business registration
   documents and the domain, reviewed by Microsoft; eligible countries are listed in its
   quickstart), then a Public Trust certificate profile. Register an Entra ID application,
   add a federated credential with issuer `https://token.actions.githubusercontent.com`,
   subject `repo:DRincs-Productions/roves-packmaster:environment:release` and
   audience `api://AzureADTokenExchange`, and grant it the *Artifact Signing Certificate
   Profile Signer* role on the certificate profile (or the account). The endpoint is the one of
   the account's region, e.g. `https://weu.codesigning.azure.net`.
3. **Apple.** In the Apple Developer account of *DRincs Productions*, create a *Developer ID
   Application* certificate and export it with its private key as a password-protected
   `.p12`. In App Store Connect (*Users and Access → Integrations → Team Keys*) create a team
   API key with the *Developer* role and download its `.p8` (downloadable once).

Environment **variables** (not secret):

| Name | Value |
| --- | --- |
| `AZURE_CLIENT_ID` | the Entra application (client) ID |
| `AZURE_TENANT_ID` | the Entra tenant ID |
| `AZURE_SUBSCRIPTION_ID` | the subscription holding the Artifact Signing account |
| `ARTIFACT_SIGNING_ENDPOINT` | the account's regional endpoint, e.g. `https://weu.codesigning.azure.net` |
| `ARTIFACT_SIGNING_ACCOUNT` | the Artifact Signing account name |
| `ARTIFACT_SIGNING_CERTIFICATE_PROFILE` | the Public Trust certificate profile name |
| `WINDOWS_SIGNING_PUBLISHER` | the certificate's subject common name, expected `DRincs Productions` |
| `APPLE_SIGNING_IDENTITY` | `Developer ID Application: DRincs Productions (<TEAM ID>)`, exactly as `security find-identity` shows it |
| `APPLE_TEAM_ID` | the 10-character team ID |
| `APPLE_API_KEY_ID` | the App Store Connect key ID |
| `APPLE_API_ISSUER` | the App Store Connect issuer ID (UUID) |

Environment **secrets**:

| Name | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | the `.p12` file, base64-encoded (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | the `.p12` password |
| `APPLE_API_PRIVATE_KEY` | the full text of the `.p8` file |

Then run `release.yml` manually from `main` with **signed** checked and check the
`packmaster-release-signed-dry-run-<os>` artifacts before cutting the first signed tag. The
first check step of each signed job lists any missing name without printing values. Secrets
reach only the steps that need them; the `.p8` is written to the runner's temp folder and
removed at the end of the job.

## Recommended IDE Setup

[VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)

## License

[MPL-2.0](LICENSE)
