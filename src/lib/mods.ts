import { invoke } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { exists, readFile, readTextFile } from "@tauri-apps/plugin-fs";

/** `mod` or `dlc` (an add-on's package.json `roves.kind`). */
export type AddonKind = "mod" | "dlc";

/** The `roves mod create` form (src-tauri/src/mods.rs `CreateRequest`). */
export interface CreateAddonRequest {
  kind: AddonKind;
  /** Mod: an unzipped package of the game; DLC: the game's source project. */
  game: string;
  id: string;
  name: string;
  description: string;
  author: string;
  /** The new project folder; `null` lets roves-cli choose (a DLC goes in
   * `<game>/dlc-src/<id>`). */
  dir: string | null;
  git: boolean;
  install: boolean;
}

/** `roves mod check --json`. */
export interface CheckAddonResult {
  id: string;
  kind: AddonKind;
  version: string;
  compatible: boolean;
  problems: string[];
  notChecked: string[];
}

/** `roves mod pack --json`. */
export interface PackAddonResult {
  path: string;
  id: string;
  kind: AddonKind;
  version: string;
  files: number;
  sha256: string;
  /** DLC only: the game project's roves-dlc.json it was recorded in. */
  registered: string | null;
}

/** Runs `roves mod create ... -y`; resolves with the created folder. */
export function createAddon(request: CreateAddonRequest): Promise<string> {
  return invoke("mod_create", { request });
}

export function checkAddon(addon: string, game: string): Promise<CheckAddonResult> {
  return invoke("mod_check", { addon, game });
}

export function packAddon(
  dir: string,
  outDir: string,
  projectDir: string | null,
): Promise<PackAddonResult> {
  return invoke("mod_pack", { dir, outDir, projectDir });
}

/** Starts `roves mod dev` in the background; `mod-dev-exit` reports its end. */
export function startAddonDev(dir: string, game: string): Promise<void> {
  return invoke("mod_dev_start", { dir, game });
}

export function stopAddonDev(): Promise<void> {
  return invoke("mod_dev_stop");
}

/** The `mod-dev-exit` event: `error` is null when the game was closed or stopped. */
export interface AddonDevExit {
  error: string | null;
}

/** What the screen shows of an add-on folder's package.json. */
export interface AddonInfo {
  dir: string;
  id: string;
  name: string;
  version: string;
  kind: AddonKind;
  description: string;
  /** `roves.game`: the game's package name and the supported version range. */
  game: { name: string; version: string } | null;
  /** A blob: URL of `cover.png`/`cover.jpg`/`cover.webp`, if present (revoke it when done). */
  coverUrl: string | null;
}

const COVERS: [string, string][] = [
  ["cover.png", "image/png"],
  ["cover.jpg", "image/jpeg"],
  ["cover.webp", "image/webp"],
];

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** Reads an add-on folder; `null` when it has no package.json. */
export async function readAddon(dir: string): Promise<AddonInfo | null> {
  const manifestPath = await join(dir, "package.json");
  if (!(await exists(manifestPath))) return null;
  const json = JSON.parse(await readTextFile(manifestPath));
  const roves = typeof json.roves === "object" && json.roves ? json.roves : {};
  const game =
    typeof roves.game === "object" && roves.game
      ? { name: text(roves.game.name), version: text(roves.game.version) }
      : null;
  let coverUrl: string | null = null;
  for (const [file, type] of COVERS) {
    const path = await join(dir, file);
    if (await exists(path)) {
      coverUrl = URL.createObjectURL(new Blob([await readFile(path)], { type }));
      break;
    }
  }
  return {
    dir,
    id: text(json.name),
    name: text(json.displayName) || text(json.name),
    version: text(json.version),
    kind: roves.kind === "dlc" ? "dlc" : "mod",
    description: text(json.description),
    game,
    coverUrl,
  };
}

/** The default add-on id for a display name: lowercase, spaces become `-`. */
export function idFromName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

/** An error from a Tauri command (a string from Rust) as text. */
export function errorText(error: unknown): string {
  return typeof error === "string" ? error : error instanceof Error ? error.message : String(error);
}
