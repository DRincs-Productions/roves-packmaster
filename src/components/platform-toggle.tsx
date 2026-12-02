import { AppleLogo, type Icon, LinuxLogo, WindowsLogo } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

export type Platform = "windows" | "linux" | "macos";

/** Exported so other platform-specific UI (e.g. the installer cards in configure.tsx) uses
 * the exact same icon per platform, instead of each picking its own. */
export const PLATFORM_ICONS: Record<Platform, Icon> = {
  windows: WindowsLogo,
  linux: LinuxLogo,
  macos: AppleLogo,
};

/** Shared look of every platform selector card (portable, installer and mobile toggles): the
 * chamfered `.cut-frame.cut-platform` variant from index.css draws the edge and surface (vivid
 * edge when pressed, muted when not, hatched when disabled, ring-coloured on keyboard focus),
 * so the button itself carries no border or background. Callers add their own sizing. */
export function platformToggleClassName(selected: boolean) {
  return cn(
    "cut-frame cut-platform flex flex-col items-center gap-2 px-4 py-3 text-sm outline-none transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    selected ? "text-primary" : "text-muted-foreground hover:text-accent-foreground",
  );
}

interface PlatformToggleProps {
  platform: Platform;
  label: string;
  selected: boolean;
  disabled?: boolean;
  onSelectedChange: (selected: boolean) => void;
}

/** A selectable, icon-labeled toggle for one platform — used instead of a plain checkbox
 * list so the platform is recognizable at a glance, not just by its text label. */
export function PlatformToggle({
  platform,
  label,
  selected,
  disabled,
  onSelectedChange,
}: PlatformToggleProps) {
  const PlatformIcon = PLATFORM_ICONS[platform];
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelectedChange(!selected)}
      className={cn("flex-1", platformToggleClassName(selected))}
    >
      <PlatformIcon size={28} weight={selected ? "fill" : "regular"} />
      {label}
    </button>
  );
}
