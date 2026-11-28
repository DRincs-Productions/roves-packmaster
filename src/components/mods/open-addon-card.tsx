import { CheckCircle, FolderOpen, Play, Stop, WarningCircle } from "@phosphor-icons/react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PathField } from "@/components/mods/path-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  type AddonDevExit,
  type AddonInfo,
  type CheckAddonResult,
  checkAddon,
  errorText,
  type PackAddonResult,
  packAddon,
  readAddon,
  startAddonDev,
  stopAddonDev,
} from "@/lib/mods";

interface OpenAddonCardProps {
  /** A folder to open (set by the create card); `null` leaves the card as it is. */
  requestedDir: string | null;
}

type Action = "open" | "check" | "pack" | "dev";

/** Shows an add-on folder's package.json and runs `roves mod check`, `pack` and `dev` on it. */
export function OpenAddonCard({ requestedDir }: OpenAddonCardProps) {
  const { t } = useTranslation();
  const [addon, setAddon] = useState<AddonInfo | null>(null);
  const [packagedGame, setPackagedGame] = useState<string | null>(null);
  const [outDir, setOutDir] = useState<string | null>(null);
  const [projectDir, setProjectDir] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckAddonResult | null>(null);
  const [pack, setPack] = useState<PackAddonResult | null>(null);
  const [devRunning, setDevRunning] = useState(false);
  const coverUrl = useRef<string | null>(null);

  const load = async (dir: string) => {
    setBusy("open");
    setError(null);
    setCheck(null);
    setPack(null);
    try {
      const info = await readAddon(dir);
      if (!info) {
        setError(t("mods.open.noPackageJson", { dir }));
        return;
      }
      if (coverUrl.current) URL.revokeObjectURL(coverUrl.current);
      coverUrl.current = info.coverUrl;
      setAddon(info);
      setOutDir(dir);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new request reloads
  useEffect(() => {
    if (requestedDir) load(requestedDir);
  }, [requestedDir]);

  // "Try in game": the game ends by itself (closed, or failed), and is stopped when the user
  // leaves this screen.
  useEffect(() => {
    const unlisten = listen<AddonDevExit>("mod-dev-exit", (event) => {
      setDevRunning(false);
      if (event.payload.error) setError(event.payload.error);
    });
    return () => {
      unlisten.then((stop) => stop());
      stopAddonDev();
      if (coverUrl.current) URL.revokeObjectURL(coverUrl.current);
    };
  }, []);

  const handleBrowse = async () => {
    const dir = await open({
      directory: true,
      multiple: false,
      title: t("mods.open.browseTitle"),
    });
    if (typeof dir === "string") {
      if (devRunning) {
        await stopAddonDev();
        setDevRunning(false);
      }
      load(dir);
    }
  };

  const run = async (action: Action, task: () => Promise<void>) => {
    setBusy(action);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const handleCheck = () =>
    run("check", async () => {
      if (!addon || !packagedGame) return;
      setCheck(null);
      setCheck(await checkAddon(addon.dir, packagedGame));
    });

  const handlePack = () =>
    run("pack", async () => {
      if (!addon || !outDir) return;
      setPack(null);
      setPack(await packAddon(addon.dir, outDir, addon.kind === "dlc" ? projectDir : null));
    });

  const handleDev = () =>
    run("dev", async () => {
      if (devRunning) {
        await stopAddonDev();
        setDevRunning(false);
        return;
      }
      if (!addon || !packagedGame) return;
      await startAddonDev(addon.dir, packagedGame);
      setDevRunning(true);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("mods.open.title")}</CardTitle>
        <CardDescription>{t("mods.open.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Button type="button" variant="outline" className="self-start" onClick={handleBrowse}>
          <FolderOpen />
          {t("mods.open.browse")}
        </Button>

        {addon && (
          <div className="flex gap-4">
            {addon.coverUrl && (
              <img
                src={addon.coverUrl}
                alt={t("mods.open.coverAlt")}
                className="aspect-video w-40 shrink-0 rounded-md border object-cover"
              />
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex items-center gap-2">
                <span className="truncate font-semibold">{addon.name}</span>
                <Badge variant="secondary">{t(`mods.kind.${addon.kind}`)}</Badge>
              </div>
              <span className="text-muted-foreground truncate font-mono text-xs">
                {addon.id} {addon.version && `@ ${addon.version}`}
              </span>
              {addon.description && <p className="text-sm">{addon.description}</p>}
              <p className="text-muted-foreground text-xs">
                {addon.game
                  ? t("mods.open.gameLine", {
                      name: addon.game.name,
                      version: addon.game.version || "*",
                    })
                  : t("mods.open.noGame")}
              </p>
              <span className="text-muted-foreground truncate font-mono text-xs">{addon.dir}</span>
            </div>
          </div>
        )}

        {addon && (
          <>
            <Separator />
            <PathField
              id="addon-packaged-game"
              label={t("mods.open.packagedGameLabel")}
              hint={t("mods.open.packagedGameHint")}
              value={packagedGame}
              placeholder={t("mods.noFolder")}
              onChange={setPackagedGame}
              disabled={devRunning}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!packagedGame || busy !== null}
                onClick={handleCheck}
              >
                {busy === "check" ? t("mods.open.checking") : t("mods.open.check")}
              </Button>
              <Button
                type="button"
                variant={devRunning ? "destructive" : "outline"}
                disabled={(!packagedGame && !devRunning) || (busy !== null && busy !== "dev")}
                onClick={handleDev}
              >
                {devRunning ? <Stop /> : <Play />}
                {devRunning ? t("mods.open.stop") : t("mods.open.tryInGame")}
              </Button>
            </div>
            {devRunning && (
              <p className="text-muted-foreground text-xs">{t("mods.open.devRunning")}</p>
            )}
            {check && (
              <Alert variant={check.compatible ? "default" : "destructive"}>
                {check.compatible ? <CheckCircle /> : <WarningCircle />}
                <AlertTitle>
                  {check.compatible ? t("mods.open.compatible") : t("mods.open.incompatible")}
                </AlertTitle>
                <AlertDescription>
                  {check.problems.length > 0 && (
                    <ul className="list-disc pl-4">
                      {check.problems.map((problem) => (
                        <li key={problem}>{problem}</li>
                      ))}
                    </ul>
                  )}
                  {check.notChecked.length > 0 && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      {t("mods.open.notChecked", { items: check.notChecked.join(", ") })}
                    </p>
                  )}
                </AlertDescription>
              </Alert>
            )}

            <Separator />
            <PathField
              id="addon-out-dir"
              label={t("mods.open.outDirLabel")}
              value={outDir}
              placeholder={t("mods.noFolder")}
              onChange={setOutDir}
            />
            {addon.kind === "dlc" && (
              <PathField
                id="addon-project-dir"
                label={t("mods.open.projectDirLabel")}
                hint={t("mods.open.projectDirHint")}
                value={projectDir}
                placeholder={t("mods.open.projectDirAuto")}
                onChange={setProjectDir}
                clearable
              />
            )}
            <Button
              type="button"
              className="self-start"
              disabled={!outDir || busy !== null}
              onClick={handlePack}
            >
              {busy === "pack" ? t("mods.open.packing") : t("mods.open.pack")}
            </Button>
            {pack && (
              <Alert>
                <CheckCircle />
                <AlertTitle>{t("mods.open.packed")}</AlertTitle>
                <AlertDescription>
                  <span className="font-mono break-all">{pack.path}</span>
                  {pack.registered && (
                    <span>{t("mods.open.registered", { file: pack.registered })}</span>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </>
        )}

        {error && (
          <Alert variant="destructive">
            <WarningCircle />
            <AlertTitle>{t("mods.errorTitle")}</AlertTitle>
            <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
