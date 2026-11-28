import { useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSettings } from "@/lib/settings-context";

type Screen = "game" | "mods";

/** The header's switch between packaging the game (source, configure, generating) and the
 * "Mods & DLC" screen. Disabled while a release is being generated. */
export function ScreenSwitch() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { settings } = useSettings();
  const current: Screen = pathname.startsWith("/mods") ? "mods" : "game";

  const handleChange = (value: Screen) => {
    if (value === current) return;
    if (value === "mods") {
      navigate({ to: "/mods" });
    } else {
      navigate({ to: settings.sourceDir ? "/configure" : "/" });
    }
  };

  return (
    <Tabs value={current} onValueChange={(value) => handleChange(value as Screen)}>
      <TabsList>
        <TabsTrigger value="game" disabled={pathname.startsWith("/generating")}>
          {t("screens.game")}
        </TabsTrigger>
        <TabsTrigger value="mods" disabled={pathname.startsWith("/generating")}>
          {t("screens.mods")}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
