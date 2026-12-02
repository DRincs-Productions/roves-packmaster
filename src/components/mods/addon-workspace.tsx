import { ArrowLeft, CheckCircle, Play, Stop, WarningCircle } from "@phosphor-icons/react";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PathField } from "@/components/mods/path-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  type AddonDevExit,
  type AddonInfo,
  type CheckAddonResult,
  checkAddon,
  errorText,
  type PackAddonResult,
  packAddon,
  startAddonDev,
  stopAddonDev,
} from "@/lib/mods";

interface AddonWorkspaceProps {
  /** The opened add-on (its cover URL is owned and revoked by the caller). */
  addon: AddonInfo;
  /** Returns to the picker; the workspace unmounts, stopping a running game. */
  onBack: () => void;
}

type Action = "check" | "pack" | "dev";

/** One opened add-on: its package.json, and `roves mod check`, `pack` and `dev` on it. */
export function AddonWorkspace({ addon, onBack }: AddonWorkspaceProps) {
  const { t } = useTranslation();
  const [packagedGame, setPackagedGame] = useState<string | null>(null);
  const [outDir, setOutDir] = useState<string | null>(addon.dir);
  const [projectDir, setProjectDir] = useState<string | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<CheckAddonResult | null>(null);
  const [pack, setPack] = useState<PackAddonResult | null>(null);
  const [devRunning, setDevRunning] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // False once the workspace is left: late results are dropped, a late game start is stopped.
  const alive = useRef(true);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  // "Try in game": the game ends by itself (closed, or failed), and is stopped when the user
  // goes back or leaves this screen.
  useEffect(() => {
    alive.current = true;
    const unlisten = listen<AddonDevExit>("mod-dev-exit", (event) => {
      if (!alive.current) return;
      setDevRunning(false);
      if (event.payload.error) setError(event.payload.error);
    });
    return () => {
      alive.current = false;
      unlisten.then((stop) => stop());
      stopAddonDev();
    };
  }, []);

  const run = async (action: Action, task: () => Promise<void>) => {
    setBusy(action);
    setError(null);
    try {
      await task();
    } catch (e) {
      if (alive.current) setError(errorText(e));
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const handleCheck = () =>
    run("check", async () => {
      if (!packagedGame) return;
      setCheck(null);
      const result = await checkAddon(addon.dir, packagedGame);
      if (alive.current) setCheck(result);
    });

  const handlePack = () =>
    run("pack", async () => {
      if (!outDir) return;
      setPack(null);
      const result = await packAddon(addon.dir, outDir, addon.kind === "dlc" ? projectDir : null);
      if (alive.current) setPack(result);
    });

  const handleDev = () =>
    run("dev", async () => {
      if (devRunning) {
        await stopAddonDev();
        if (alive.current) setDevRunning(false);
        return;
      }
      if (!packagedGame) return;
      await startAddonDev(addon.dir, packagedGame);
      if (alive.current) setDevRunning(true);
      else await stopAddonDev();
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col items-start gap-3">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          {t("common.back")}
        </Button>
        <div className="flex min-w-0 items-center gap-3">
          <h1 ref={headingRef} tabIndex={-1} className="page-title truncate outline-none">
            {addon.name || addon.id || addon.dir}
          </h1>
          <Badge variant="secondary">{t(`mods.kind.${addon.kind}`)}</Badge>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <Card>
          <CardContent className="flex flex-col gap-3">
            {addon.coverUrl && (
              <img
                src={addon.coverUrl}
                alt={t("mods.open.coverAlt")}
                className="aspect-video w-full rounded-md border object-cover"
              />
            )}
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
            <span className="text-muted-foreground font-mono text-xs break-all">{addon.dir}</span>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-col gap-4">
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

            {error && (
              <Alert variant="destructive">
                <WarningCircle />
                <AlertTitle>{t("mods.errorTitle")}</AlertTitle>
                <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
