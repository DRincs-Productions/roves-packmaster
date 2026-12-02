import { FolderOpen } from "@phosphor-icons/react";
import { open } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

interface PathFieldProps {
  id: string;
  label: string;
  hint?: string;
  value: string | null;
  placeholder: string;
  onChange: (path: string | null) => void;
  /** Shows a Clear button when a value is set. */
  clearable?: boolean;
  disabled?: boolean;
}

/** A folder picked with the system dialog, shown read-only like the source folder field. */
export function PathField({
  id,
  label,
  hint,
  value,
  placeholder,
  onChange,
  clearable,
  disabled,
}: PathFieldProps) {
  const { t } = useTranslation();
  const hintId = hint ? `${id}-hint` : undefined;

  const handleBrowse = async () => {
    const path = await open({
      directory: true,
      multiple: false,
      title: label,
      defaultPath: value ?? undefined,
    });
    // `null` when the dialog was cancelled: the current value stays.
    if (typeof path === "string") onChange(path);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {hint && (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      )}
      <div className="flex gap-2">
        {/* <output> is labelable, so the label and the chosen path are read together. */}
        <output
          id={id}
          title={value ?? undefined}
          aria-describedby={hintId}
          className="border-input text-muted-foreground flex h-9 min-w-0 flex-1 items-center truncate rounded-md border bg-transparent px-3 text-sm"
        >
          {value ?? placeholder}
        </output>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-describedby={id}
          onClick={handleBrowse}
        >
          <FolderOpen />
          {t("common.browse")}
        </Button>
        {clearable && value && (
          <Button type="button" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
            {t("configure.icon.clear")}
          </Button>
        )}
      </div>
    </div>
  );
}
