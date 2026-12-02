import { GameController, PuzzlePiece } from "@phosphor-icons/react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSettings } from "@/lib/settings-context";

type Screen = "game" | "mods";

// The selected tab's fill is a chamfered background image (index.css .cut-tab), so the
// rectangular default fill and shadow are switched off.
const tabClassName =
  "cut-tab rounded-none px-3 data-active:bg-transparent group-data-[variant=default]/tabs-list:data-active:shadow-none";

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
      {/* cut-frame / cut-tab (index.css): chamfered red-edged frame drawn behind the tabs. */}
      <TabsList className="cut-frame h-10 gap-1 rounded-none bg-transparent px-2 py-1">
        <TabsTrigger
          value="game"
          disabled={pathname.startsWith("/generating")}
          className={tabClassName}
        >
          <GameController aria-hidden="true" />
          {t("screens.game")}
        </TabsTrigger>
        <TabsTrigger
          value="mods"
          disabled={pathname.startsWith("/generating")}
          className={tabClassName}
        >
          <PuzzlePiece aria-hidden="true" />
          {t("screens.mods")}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}
