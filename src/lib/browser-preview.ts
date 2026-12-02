import { mockIPC } from "@tauri-apps/api/mocks";
import { version } from "../../package.json";

const demoSource = "/preview/demo-game/dist";

export function installBrowserPreview() {
  let settings: unknown;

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
          return;
        case "plugin:store|save":
        case "mod_dev_stop":
          return;
        case "plugin:dialog|open":
          return (payload?.options as { directory?: boolean } | undefined)?.directory
            ? demoSource
            : null;
        case "plugin:fs|exists":
          return payload?.path === `${demoSource}/index.html`;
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
