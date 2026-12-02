import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CreateAddonCard } from "@/components/mods/create-addon-card";
import { OpenAddonCard } from "@/components/mods/open-addon-card";

export const Route = createFileRoute("/mods")({
  component: ModsView,
});

/** "Mods & DLC": create an add-on project, then check, pack and try it with roves-cli's
 * `roves mod` commands (src-tauri/src/mods.rs). */
function ModsView() {
  const { t } = useTranslation();
  const [requestedDir, setRequestedDir] = useState<string | null>(null);

  return (
    <div className="flex w-full max-w-5xl flex-col gap-7">
      <div className="space-y-3">
        <h1 className="page-title">{t("mods.title")}</h1>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {t("mods.description")}
        </p>
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[0.85fr_1.15fr]">
        <OpenAddonCard requestedDir={requestedDir} />
        <CreateAddonCard onOpen={setRequestedDir} />
      </div>
    </div>
  );
}
