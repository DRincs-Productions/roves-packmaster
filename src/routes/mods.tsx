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
    <div className="flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold">{t("mods.title")}</h1>
        <p className="text-muted-foreground text-sm">{t("mods.description")}</p>
      </div>
      <OpenAddonCard requestedDir={requestedDir} />
      <CreateAddonCard onOpen={setRequestedDir} />
    </div>
  );
}
