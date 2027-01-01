import { mockIPC } from "@tauri-apps/api/mocks";
import i18n from "@/i18n";
import { version } from "../../package.json";

const demoGame = "/preview/demo-game";
const demoSource = `${demoGame}/dist`;
const demoAddon = "/preview/demo-addon";
const demoAddonManifest = `${demoAddon}/package.json`;
const demoAddonPackage = JSON.stringify({
  name: "@demo/new-ending",
  displayName: "New ending",
  version: "1.0.0",
  description: "A demo mod for the browser preview.",
  roves: { kind: "mod", game: { name: "demo-game", version: "^1.0.0" } },
});

// Only the demo add-on folder survives a reload; every other setting stays in memory.
const addonDirKey = "packmaster-preview-addon-dir";

function readStoredAddonDir(): string | null {
  try {
    return localStorage.getItem(addonDirKey) === demoAddon ? demoAddon : null;
  } catch {
    return null;
  }
}

function rememberAddonDir(dir: unknown) {
  try {
    if (dir === demoAddon) localStorage.setItem(addonDirKey, demoAddon);
    else localStorage.removeItem(addonDirKey);
  } catch {
    // Storage unavailable (private mode): the folder is simply not remembered.
  }
}

/** `plugin:path|join` for the preview's POSIX-style fake paths. */
function joinPaths(paths: unknown): string {
  const parts = Array.isArray(paths) ? paths.filter((part) => typeof part === "string") : [];
  return parts.join("/").replace(/\/+/g, "/");
}

export function installBrowserPreview() {
  const storedAddonDir = readStoredAddonDir();
  // loadSettings merges this with the defaults.
  let settings: unknown = storedAddonDir ? { addonDir: storedAddonDir } : undefined;

  mockIPC(
    (command, args) => {
      const payload = args as Record<string, unknown> | undefined;
      const platforms = Array.isArray(payload?.platforms) ? payload.platforms : [];

      switch (command) {
        case "plugin:app|version":
          return version;
        case "plugin:store|load":
          return 1;
        case "plugin:store|get":
          return [settings, settings !== undefined];
        case "plugin:store|set":
          settings = payload?.value;
          rememberAddonDir((settings as { addonDir?: unknown } | undefined)?.addonDir);
          return;
        case "plugin:store|save":
        case "mod_dev_stop":
          return;
        case "plugin:dialog|open": {
          const options = payload?.options as { directory?: boolean; title?: string } | undefined;
          if (!options?.directory) return null;
          // The "Open an add-on" chooser gets the demo add-on. The "Game folder" fields on
          // Mods & DLC (create a mod or DLC, check and try an add-on) share one label and get
          // the demo game root: a packaged game for a mod, the source project for a DLC. The
          // Game screen's source and every other folder field keep the demo build folder.
          if (options.title === i18n.t("mods.open.browseTitle")) return demoAddon;
          if (options.title === i18n.t("mods.gameFolderLabel")) return demoGame;
          return demoSource;
        }
        case "plugin:path|join":
          return joinPaths(payload?.paths);
        case "plugin:fs|exists":
          return (
            payload?.path === `${demoSource}/index.html` || payload?.path === demoAddonManifest
          );
        case "plugin:fs|read_text_file":
          if (payload?.path === demoAddonManifest) {
            return Array.from(new TextEncoder().encode(demoAddonPackage));
          }
          throw new Error(`No such file in the browser preview: ${String(payload?.path)}`);
        case "check_shell_availability":
          return platforms.map((platform) => [platform, true]);
        case "check_installer_availability":
          return platforms.map((platform) => [platform, true, null]);
        case "check_android_availability":
        case "check_ios_availability":
          return [true, null];
        case "check_android_signing_status":
          return { configured: false, keystorePath: null, keyAlias: null };
        case "check_ios_signing_status":
          return { configured: false, certificateP12Path: null, teamId: null };
        case "shell_cache_size":
          return 0;
        case "check_media":
          return {
            files: [{ path: "assets/intro.mp4", codecs: ["H.264", "AAC"] }],
            ffmpeg: null,
            downloadSize: 29_581_307,
          };
        case "generate_release":
          return "/preview/release";
        case "plugin:opener|open_path":
          return;
        case "plugin:opener|open_url":
          if (typeof payload?.url === "string" && payload.url.startsWith("https://")) {
            window.open(payload.url, "_blank", "noopener,noreferrer");
          }
          return;
        default:
          throw new Error(`Desktop command unavailable in the browser preview: ${command}`);
      }
    },
    { shouldMockEvents: true },
  );
}
