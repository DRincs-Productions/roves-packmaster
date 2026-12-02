import { createRootRoute, Outlet } from "@tanstack/react-router";
import { BrandHeader } from "@/components/brand/brand-header";
import { InfoPopover } from "@/components/brand/info-popover";
import { LanguageSwitcher } from "@/components/brand/language-switcher";
import { ScreenSwitch } from "@/components/brand/screen-switch";
import { ThemeToggle } from "@/components/brand/theme-toggle";

export const Route = createRootRoute({
  component: RootLayout,
});

// Every view shows the brand header (icon + logo — see this project's own
// CLAUDE.md) via this shared layout, so no individual route needs to
// remember to render it itself.
function RootLayout() {
  return (
    <div className="flex min-h-svh flex-col">
      <div className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-7">
          <BrandHeader />
          <ScreenSwitch />
          <div className="flex items-center gap-2">
            <InfoPopover />
            <ThemeToggle />
            <LanguageSwitcher />
          </div>
        </div>
      </div>
      <main className="screen-view flex flex-1 flex-col items-center px-4 py-7 sm:px-7 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
