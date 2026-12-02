import "./lib/theme";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { isTauri } from "@tauri-apps/api/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./i18n";
import "./index.css";
import { SettingsProvider } from "./lib/settings-context";
import { routeTree } from "./routeTree.gen";

if (import.meta.env.DEV && !isTauri()) {
  const { installBrowserPreview } = await import("./lib/browser-preview");
  installBrowserPreview();
}

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

// biome-ignore lint/style/noNonNullAssertion: #root is always present in index.html
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SettingsProvider>
      <RouterProvider router={router} />
    </SettingsProvider>
  </StrictMode>,
);
