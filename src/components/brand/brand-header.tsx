import { getVersion } from "@tauri-apps/api/app";
import { useEffect, useState } from "react";
import roversIcon from "@/assets/roves-icon.svg";

/**
 * Shown on every view (see this project's own CLAUDE.md) — the icon and the
 * "Roves Packmaster" wordmark together, in the engine's own boot-splash font
 * (Metal Mania, `font-heading`), so this tool reads as unmistakably part of
 * the same product. Packmaster's own version (not the targeted shell's — see
 * src/lib/shell-version.ts for that) is shown small next to the wordmark.
 */
export function BrandHeader() {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    getVersion().then(setVersion);
  }, []);

  return (
    <header className="flex items-center gap-2.5">
      <img src={roversIcon} alt="" className="size-9 shrink-0" />
      <span className="font-heading text-2xl leading-none">Roves Packmaster</span>
      {version && (
        <span className="text-muted-foreground hidden text-xs lg:inline">v{version}</span>
      )}
    </header>
  );
}
