import { ArrowRight, WarningCircle } from "@phosphor-icons/react";
import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import { PathField } from "@/components/mods/path-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface OpenAddonCardProps {
  /** The folder in the chooser (the last one opened until another is picked). */
  dir: string | null;
  onSelect: (dir: string | null) => void;
  /** Reads the folder's package.json and, if it has one, opens the add-on workspace. */
  onContinue: () => void;
  opening: boolean;
  error: string | null;
  /** The Continue button, focused again when the user comes back from the workspace. */
  continueRef?: Ref<HTMLButtonElement>;
}

/** Picks an add-on folder; the opened add-on is shown by `AddonWorkspace`. */
export function OpenAddonCard({
  dir,
  onSelect,
  onContinue,
  opening,
  error,
  continueRef,
}: OpenAddonCardProps) {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("mods.open.title")}</CardTitle>
        <CardDescription>{t("mods.open.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <PathField
          id="addon-dir"
          label={t("mods.open.browseTitle")}
          value={dir}
          placeholder={t("mods.noFolder")}
          onChange={onSelect}
          disabled={opening}
        />
        <Button
          ref={continueRef}
          type="button"
          className="self-start"
          disabled={!dir || opening}
          aria-busy={opening}
          onClick={onContinue}
        >
          {opening ? t("source.analyzing") : t("common.continue")}
          <ArrowRight aria-hidden="true" />
        </Button>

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
