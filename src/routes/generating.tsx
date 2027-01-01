import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openPath, openUrl } from "@tauri-apps/plugin-opener";
import { useAnimate } from "motion/react-mini";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { checkMedia, type MediaCheck } from "@/lib/media";
import { useSettings } from "@/lib/settings-context";

export const Route = createFileRoute("/generating")({
  component: GeneratingView,
});

type Status = "running" | "done" | "error";

// Emitted from src-tauri/src/bundle.rs's `generate_release` — one selected platform can be
// mid-download while another is already packing, so this only ever drives an overall
// progress bar, not a strict linear percentage.
interface BundleProgressEvent {
  platform: string;
  phase:
    | "checking"
    | "converting"
    | "downloading"
    | "assembling"
    | "packing"
    | "zipping"
    | "packaging"
    | "downloading-jre"
    | "downloading-sdk"
    | "downloading-project"
    | "done";
  fraction: number;
}

function GeneratingView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const [successIcon, animate] = useAnimate<HTMLSpanElement>();
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<Status>("running");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phaseText, setPhaseText] = useState<string | null>(null);
  // The MP4 files the player cannot play, while the user decides what to do with them.
  const [media, setMedia] = useState<MediaCheck | null>(null);
  const chooseConvertRef = useRef<(convert: boolean) => void>(() => {});
  const releaseDirRef = useRef<string | null>(null);

  useEffect(() => {
    if (!settings.sourceDir) {
      navigate({ to: "/" });
      return;
    }

    let cancelled = false;
    let unlisten: UnlistenFn | undefined;
    const platformProgress = new Map<string, number>();
    // One progress stream per output platform (bundle.rs emits `bundle-progress` per platform
    // id): a desktop platform counts once whether it builds the portable zip, installers or
    // both, plus each mobile platform.
    const desktop = (["windows", "linux", "macos"] as const).map(
      (p) => settings.portable[p] || settings.installers[p].enabled,
    );
    const platformCount = [
      ...desktop,
      settings.mobile.android.enabled,
      settings.mobile.ios.enabled,
    ].filter(Boolean).length;

    async function run() {
      unlisten = await listen<BundleProgressEvent>("bundle-progress", (event) => {
        const { platform, phase, fraction } = event.payload;
        platformProgress.set(platform, fraction);
        if (platformCount > 0) {
          const total = [...platformProgress.values()].reduce((sum, value) => sum + value, 0);
          setProgress(Math.min(100, Math.round((total / platformCount) * 100)));
        }
        setPhaseText(t(`generating.phase.${phase}`, { platform: t(`system.${platform}`) }));
      });

      try {
        const sourceDir = settings.sourceDir as string;
        const releaseInfo = settings.releaseInfoByPath[sourceDir];
        let convertMp4 = true;
        if (desktop.some(Boolean)) {
          const check = await checkMedia(sourceDir);
          if (cancelled) return;
          if (check.files.length > 0) {
            setMedia(check);
            convertMp4 = await new Promise<boolean>((resolve) => {
              chooseConvertRef.current = resolve;
            });
            setMedia(null);
          }
        }
        const releaseDir = await invoke<string>("generate_release", {
          settings,
          name: releaseInfo?.name || "",
          version: releaseInfo?.version || "",
          convertMp4,
        });
        if (cancelled) return;
        releaseDirRef.current = releaseDir;
        setProgress(100);
        setStatus("done");
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(error instanceof Error ? error.message : String(error));
          setStatus("error");
        }
      }
    }

    run();
    return () => {
      cancelled = true;
      unlisten?.();
    };
    // `navigate` (TanStack Router) is a stable reference across renders —
    // listing it doesn't cause this effect to re-run on every render, it's
    // just here to satisfy the lint rule honestly rather than suppress it.
  }, [settings, navigate, t]);

  useEffect(() => {
    if (status !== "done" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = animate(
      successIcon.current,
      { opacity: [0.75, 1], transform: ["scale(0.9)", "scale(1)"] },
      { duration: 0.18, ease: [0.23, 1, 0.32, 1] },
    );
    return () => animation.stop();
  }, [animate, status, successIcon]);

  const handleOpenFolder = async () => {
    if (releaseDirRef.current) {
      await openPath(releaseDirRef.current);
    }
  };

  return (
    <section className="hero-frame my-auto w-full max-w-xl" aria-live="polite">
      <div className="hero-frame-panel">
        <div className="flex flex-col items-center p-6 text-center sm:p-10">
          {status === "running" && media && (
            <Mp4Question media={media} choose={(convert) => chooseConvertRef.current(convert)} />
          )}

          {status === "running" && !media && (
            <div className="flex w-full flex-col gap-4">
              <h1 className="page-title">{t("generating.title")}</h1>
              <Progress value={progress} />
              {phaseText && <p className="text-sm text-muted-foreground">{phaseText}</p>}
            </div>
          )}

          {status === "done" && (
            <div className="flex flex-col items-center gap-3">
              <span ref={successIcon}>
                <CheckCircle className="size-12 text-success" weight="fill" aria-hidden="true" />
              </span>
              <h1 className="page-title">{t("generating.doneTitle")}</h1>
              <p className="text-muted-foreground max-w-sm text-sm">
                {t("generating.doneDescription", { folder: "release" })}
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate({ to: "/configure" })}
                >
                  {t("generating.startOver")}
                </Button>
                <Button type="button" onClick={handleOpenFolder}>
                  {t("generating.openFolder")}
                </Button>
              </div>
            </div>
          )}

          {status === "error" && (
            <div className="flex flex-col items-center gap-3">
              <WarningCircle className="text-destructive size-10" weight="fill" />
              <h1 className="page-title">{t("generating.errorTitle")}</h1>
              <p className="text-muted-foreground max-w-sm text-sm">
                {errorMessage ?? t("generating.errorGeneric")}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/configure" })}
              >
                {t("generating.startOver")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** The MP4 files found in the game: what they need, and why MP4 is a poor choice. */
function Mp4Question({ media, choose }: { media: MediaCheck; choose: (convert: boolean) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const canConvert = media.ffmpeg !== null || media.downloadSize !== null;
  const shown = media.files.slice(0, 5);
  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="page-title">{t("generating.mp4.title")}</h1>
      <Alert>
        <WarningCircle weight="fill" aria-hidden="true" />
        <AlertTitle>{t("generating.mp4.found")}</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <ul className="list-disc pl-4 break-all">
            {shown.map((file) => (
              <li key={file.path}>
                {file.path} ({file.codecs.join(", ")})
              </li>
            ))}
            {media.files.length > shown.length && (
              <li>{t("generating.mp4.more", { count: media.files.length - shown.length })}</li>
            )}
          </ul>
          <p>{t("generating.mp4.convert")}</p>
          {media.ffmpeg === null && media.downloadSize !== null && (
            <p>
              {t("generating.mp4.ffmpeg", { size: Math.round(media.downloadSize / 1_000_000) })}
            </p>
          )}
          <p>
            {t("generating.mp4.advice")}{" "}
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => openUrl("https://pixijs.io/assetpack/")}
            >
              {t("generating.mp4.link")}
            </button>
          </p>
        </AlertDescription>
      </Alert>
      <div className="flex flex-wrap justify-center gap-3">
        <Button type="button" variant="ghost" onClick={() => navigate({ to: "/configure" })}>
          {t("generating.startOver")}
        </Button>
        <Button type="button" variant="outline" onClick={() => choose(false)}>
          {t("generating.mp4.skip")}
        </Button>
        {canConvert && (
          <Button type="button" onClick={() => choose(true)}>
            {t(media.ffmpeg === null ? "generating.mp4.install" : "generating.mp4.convertButton")}
          </Button>
        )}
      </div>
    </div>
  );
}
