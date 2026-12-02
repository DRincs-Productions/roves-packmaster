import { AndroidLogo, AppleLogo, type Icon } from "@phosphor-icons/react";
import { platformToggleClassName } from "@/components/platform-toggle";
import { cn } from "@/lib/utils";

export type MobilePlatform = "android" | "ios";

/** Exported so other mobile-specific UI uses the exact same icon per platform, mirroring
 * platform-toggle.tsx's own PLATFORM_ICONS for desktop. */
export const MOBILE_PLATFORM_ICONS: Record<MobilePlatform, Icon> = {
  android: AndroidLogo,
  ios: AppleLogo,
};

interface MobilePlatformToggleProps {
  platform: MobilePlatform;
  label: string;
  selected: boolean;
  disabled?: boolean;
  onSelectedChange: (selected: boolean) => void;
}

/** A selectable, icon-labeled toggle for one mobile platform -- the whole card is the
 * control (click anywhere to toggle), exactly mirroring platform-toggle.tsx's own
 * PlatformToggle for desktop/portable, rather than a separate checkbox. */
export function MobilePlatformToggle({
  platform,
  label,
  selected,
  disabled,
  onSelectedChange,
}: MobilePlatformToggleProps) {
  const PlatformIcon = MOBILE_PLATFORM_ICONS[platform];
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelectedChange(!selected)}
      className={cn(
        // Unlike platform-toggle.tsx's own PlatformToggle (flex-1, sized to share a row of
        // 3), this is normally the only card in its row -- fixed to roughly the same width
        // a Windows/Linux/macOS card ends up at, rather than stretching to fill the row.
        "w-full max-w-[200px]",
        platformToggleClassName(selected),
      )}
    >
      <PlatformIcon size={28} weight={selected ? "fill" : "regular"} />
      {label}
    </button>
  );
}
