import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AddonWorkspace } from "@/components/mods/addon-workspace";
import { CreateAddonCard } from "@/components/mods/create-addon-card";
import { OpenAddonCard } from "@/components/mods/open-addon-card";
import { type AddonInfo, errorText, readAddon } from "@/lib/mods";
import { useSettings } from "@/lib/settings-context";

export const Route = createFileRoute("/mods")({
  component: ModsView,
});

/** Revokes the object URL a ref holds (an add-on cover), if any, and clears the ref. */
function releaseUrl(ref: { current: string | null }) {
  if (ref.current) URL.revokeObjectURL(ref.current);
  ref.current = null;
}

/** "Mods & DLC": a landing (open or create an add-on), then a workspace for the opened add-on
 * that checks, packs and tries it with roves-cli's `roves mod` commands (src-tauri/src/mods.rs).
 * Only one of the two is mounted at a time. */
function ModsView() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  // The folder in the chooser: `null` shows the last one opened (remembered across launches).
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const shownDir = selectedDir ?? settings.addonDir;
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [addon, setAddon] = useState<AddonInfo | null>(null);
  const coverUrl = useRef<string | null>(null);
  // Bumped by every open and on unmount: a slower, older read never replaces a newer one.
  const loadId = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  // Set by the first chooser/workspace swap: the route's own entry is animated by the router's
  // screen transition, only later swaps get the in-route enter (.screen-enter, src/index.css).
  const [swapped, setSwapped] = useState(false);
  const enterClass = swapped ? " screen-enter" : "";

  const releaseCover = () => releaseUrl(coverUrl);

  useEffect(
    () => () => {
      loadId.current++;
      releaseUrl(coverUrl);
    },
    [],
  );

  // Back from the workspace: focus Continue again (the folder just opened is still chosen),
  // or the page heading if Continue can't take focus.
  useEffect(() => {
    if (addon || !returning.current) return;
    returning.current = false;
    const button = continueRef.current;
    if (button && !button.disabled) button.focus();
    else headingRef.current?.focus();
  }, [addon]);

  const load = async (dir: string) => {
    const request = ++loadId.current;
    const isCurrent = () => request === loadId.current;
    setOpening(true);
    setOpenError(null);
    try {
      const info = await readAddon(dir);
      if (!isCurrent()) {
        if (info?.coverUrl) URL.revokeObjectURL(info.coverUrl);
        return;
      }
      if (!info) {
        setOpenError(t("mods.open.noPackageJson", { dir }));
        return;
      }
      releaseCover();
      coverUrl.current = info.coverUrl;
      updateSettings({ addonDir: dir });
      setAddon(info);
      setSwapped(true);
    } catch (e) {
      if (isCurrent()) setOpenError(errorText(e));
    } finally {
      if (isCurrent()) setOpening(false);
    }
  };

  const handleSelect = (dir: string | null) => {
    setSelectedDir(dir);
    setOpenError(null);
  };

  const handleContinue = () => {
    if (shownDir) load(shownDir);
  };

  // A project just created opens at once.
  const handleOpenCreated = (dir: string) => {
    setSelectedDir(dir);
    load(dir);
  };

  const handleBack = () => {
    returning.current = true;
    setAddon(null);
    setSwapped(true);
    releaseCover();
  };

  if (addon) {
    return (
      <div key="workspace" className={`flex w-full max-w-5xl flex-col${enterClass}`}>
        <AddonWorkspace addon={addon} onBack={handleBack} />
      </div>
    );
  }

  return (
    <div key="chooser" className={`flex w-full max-w-5xl flex-col gap-7${enterClass}`}>
      <div className="space-y-3">
        <h1 ref={headingRef} tabIndex={-1} className="page-title outline-none">
          {t("mods.title")}
        </h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {t("mods.description")}
        </p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <OpenAddonCard
          dir={shownDir}
          onSelect={handleSelect}
          onContinue={handleContinue}
          opening={opening}
          error={openError}
          continueRef={continueRef}
        />
        <CreateAddonCard onOpen={handleOpenCreated} />
      </div>
    </div>
  );
}
