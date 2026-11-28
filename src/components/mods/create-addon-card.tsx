import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { join } from "@tauri-apps/api/path";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { PathField } from "@/components/mods/path-field";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { type AddonKind, createAddon, errorText, idFromName } from "@/lib/mods";

interface CreateAddonCardProps {
  /** Opens the created folder in the "Open an add-on" card. */
  onOpen: (dir: string) => void;
}

/** `roves mod create ... -y`: a new TypeScript mod or DLC project for one game. */
export function CreateAddonCard({ onOpen }: CreateAddonCardProps) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<AddonKind>("mod");
  const [game, setGame] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [id, setId] = useState("");
  const [idEdited, setIdEdited] = useState(false);
  const [description, setDescription] = useState("");
  const [author, setAuthor] = useState("");
  const [location, setLocation] = useState<string | null>(null);
  const [git, setGit] = useState(true);
  const [install, setInstall] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [targetDir, setTargetDir] = useState<string | null>(null);

  // The project folder: `<location>/<id without its @scope>`. Without a location a DLC goes in
  // the game project's dlc-src/ (the CLI default); a mod needs one.
  const idTrimmed = id.trim();
  useEffect(() => {
    const base = idTrimmed.split("/").pop() ?? "";
    if (!location || !base) {
      setTargetDir(null);
      return;
    }
    let cancelled = false;
    join(location, base).then((dir) => {
      if (!cancelled) setTargetDir(dir);
    });
    return () => {
      cancelled = true;
    };
  }, [location, idTrimmed]);

  const canCreate =
    !busy && Boolean(game) && idTrimmed.length > 0 && (kind === "dlc" || Boolean(targetDir));

  const handleCreate = async () => {
    if (!game) return;
    setBusy(true);
    setError(null);
    setCreated(null);
    try {
      setCreated(
        await createAddon({
          kind,
          game,
          id: idTrimmed,
          name,
          description,
          author,
          dir: targetDir,
          git,
          install,
        }),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("mods.create.title")}</CardTitle>
        <CardDescription>{t("mods.create.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="addon-kind">{t("mods.create.kindLabel")}</Label>
          <Select value={kind} onValueChange={(value) => setKind(value as AddonKind)}>
            <SelectTrigger id="addon-kind" className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mod">{t("mods.kind.mod")}</SelectItem>
              <SelectItem value="dlc">{t("mods.kind.dlc")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <PathField
          id="addon-game"
          label={
            kind === "mod" ? t("mods.create.gamePackageLabel") : t("mods.create.gameProjectLabel")
          }
          hint={
            kind === "mod" ? t("mods.create.gamePackageHint") : t("mods.create.gameProjectHint")
          }
          value={game}
          placeholder={t("mods.noFolder")}
          onChange={setGame}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="addon-name">{t("mods.create.nameLabel")}</Label>
          <Input
            id="addon-name"
            value={name}
            placeholder={t("mods.create.namePlaceholder")}
            onChange={(e) => {
              setName(e.target.value);
              if (!idEdited) setId(idFromName(e.target.value));
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="addon-id">{t("mods.create.idLabel")}</Label>
          <Input
            id="addon-id"
            value={id}
            placeholder="@me/new-ending"
            onChange={(e) => {
              setId(e.target.value);
              setIdEdited(e.target.value.length > 0);
            }}
          />
          <p className="text-muted-foreground text-xs">{t("mods.create.idHint")}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="addon-description">{t("mods.create.descriptionLabel")}</Label>
          <Textarea
            id="addon-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="addon-author">{t("mods.create.authorLabel")}</Label>
          <Input id="addon-author" value={author} onChange={(e) => setAuthor(e.target.value)} />
        </div>
        <PathField
          id="addon-location"
          label={t("mods.create.locationLabel")}
          hint={
            kind === "mod" ? t("mods.create.locationHintMod") : t("mods.create.locationHintDlc")
          }
          value={location}
          placeholder={kind === "mod" ? t("mods.noFolder") : t("mods.create.locationDefaultDlc")}
          onChange={setLocation}
          clearable
        />
        {targetDir && (
          <p className="text-muted-foreground text-xs">
            {t("mods.create.targetPreview")} <span className="font-mono">{targetDir}</span>
          </p>
        )}
        <div className="flex items-center gap-2">
          <Checkbox id="addon-git" checked={git} onCheckedChange={(checked) => setGit(checked)} />
          <Label htmlFor="addon-git">{t("mods.create.gitLabel")}</Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="addon-install"
            checked={install}
            onCheckedChange={(checked) => setInstall(checked)}
          />
          <Label htmlFor="addon-install">{t("mods.create.installLabel")}</Label>
        </div>

        {error && (
          <Alert variant="destructive">
            <WarningCircle />
            <AlertTitle>{t("mods.errorTitle")}</AlertTitle>
            <AlertDescription className="whitespace-pre-wrap">{error}</AlertDescription>
          </Alert>
        )}
        {created && (
          <Alert>
            <CheckCircle />
            <AlertTitle>{t("mods.create.created")}</AlertTitle>
            <AlertDescription>
              <span className="font-mono break-all">{created}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={() => onOpen(created)}
              >
                {t("mods.create.openCreated")}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <Button type="button" className="self-end" disabled={!canCreate} onClick={handleCreate}>
          {busy ? t("mods.create.creating") : t("mods.create.createButton")}
        </Button>
      </CardContent>
    </Card>
  );
}
