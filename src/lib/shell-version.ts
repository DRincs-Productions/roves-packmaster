// The same pin is embedded by the Rust packager. Update shell-version.txt after verifying
// a new engine release; do not add another version literal in either layer.
import pinnedShellVersion from "./shell-version.txt?raw";

export const TARGET_SHELL_VERSION = pinnedShellVersion.trim();

const LATEST_RELEASE_API_URL =
  "https://api.github.com/repos/DRincs-Productions/roves/releases/latest";

export const ROVES_RELEASES_URL = "https://github.com/DRincs-Productions/roves/releases/latest";

export const ROVES_WEBSITE_URL = "https://roves.pixi-vn.com";

export interface ShellVersionCheckResult {
  current: string;
  latest: string;
  isUpdateAvailable: boolean;
}

// The pin is a patch range (`v0.9.x`): every `v0.9.N` is already covered, so only a newer
// minor or major counts as an update.
function parseVersion(tag: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+|x)/.exec(tag);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), match[3] === "x" ? Infinity : Number(match[3])];
}

function isNewer(latest: string, current: string): boolean {
  const latestParts = parseVersion(latest);
  const currentParts = parseVersion(current);
  if (!latestParts || !currentParts) return false;
  for (let i = 0; i < 3; i++) {
    if (latestParts[i] !== currentParts[i]) return latestParts[i] > currentParts[i];
  }
  return false;
}

// Fails silently (returns null) on any network/parse error — this is a non-critical,
// best-effort notice, not something that should ever block or error out Packmaster itself.
export async function checkForNewShellVersion(): Promise<ShellVersionCheckResult | null> {
  try {
    const response = await fetch(LATEST_RELEASE_API_URL);
    if (!response.ok) return null;
    const data = await response.json();
    const latest = typeof data?.tag_name === "string" ? data.tag_name : null;
    if (!latest) return null;
    return {
      current: TARGET_SHELL_VERSION,
      latest,
      isUpdateAvailable: isNewer(latest, TARGET_SHELL_VERSION),
    };
  } catch {
    return null;
  }
}
