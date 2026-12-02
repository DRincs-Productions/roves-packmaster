// Persisted the same way as the language choice (see src/i18n/index.ts):
// synchronously in localStorage, not in the async settings store, so the
// theme is on <html> before React mounts — first paint and portalled
// popovers/menus are already in the right palette. localStorage persists in
// both the Tauri webview and a plain browser preview.
//
// index.html carries an inline copy of `applyTheme(readStoredTheme())` for the
// very first paint; keep its storage key in sync with THEME_STORAGE_KEY.
export const THEME_STORAGE_KEY = "roves-packmaster:theme";

export type Theme = "dark" | "light";

export function readStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  root.style.colorScheme = theme;
}

export function saveTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
}

applyTheme(readStoredTheme());
