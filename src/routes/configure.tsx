import { File, FolderOpen, Image, WarningCircle, X } from "@phosphor-icons/react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { open } from "@tauri-apps/plugin-dialog";
import { exists } from "@tauri-apps/plugin-fs";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { InstallerCard } from "@/components/installer-card";
import { type MobilePlatform, MobilePlatformToggle } from "@/components/mobile-platform-toggle";
import { type Platform, PlatformToggle } from "@/components/platform-toggle";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { checkAndroidAvailability } from "@/lib/android-availability";
import {
  type AndroidSigningStatus,
  checkAndroidSigningStatus,
  clearAndroidSigning,
  generateAndroidKeystore,
  importAndroidKeystore,
} from "@/lib/android-signing";
import {
  checkInstallerAvailability,
  type InstallerAvailability,
} from "@/lib/installer-availability";
import { checkIosAvailability } from "@/lib/ios-availability";
import {
  checkIosSigningStatus,
  clearIosSigning,
  type IosSigningStatus,
  importIosSigning,
} from "@/lib/ios-signing";
import { readParentPackageJson } from "@/lib/release-info";
import type { MobileOrientation } from "@/lib/settings";
import { useSettings } from "@/lib/settings-context";
import { checkShellAvailability } from "@/lib/shell-availability";
import { readWebManifest, type WebManifestInfo } from "@/lib/web-manifest";

export const Route = createFileRoute("/configure")({
  component: ConfigureView,
});

const PORTABLE_PLATFORMS: Platform[] = ["windows", "linux", "macos"];

const MOBILE_PLATFORMS: MobilePlatform[] = ["android", "ios"];

const MOBILE_ORIENTATIONS: MobileOrientation[] = [
  "any",
  "natural",
  "landscape",
  "landscape-primary",
  "landscape-secondary",
  "portrait",
  "portrait-primary",
  "portrait-secondary",
];

// Only one real installer format exists per platform today — see README.md's own
// "nsis/rpm/appimage aren't implemented yet" — but each card's format picker is a
// multi-select regardless (see installer-card.tsx), so a second format later just means
// adding an entry here, not reshaping the UI.
const INSTALLER_FORMATS: Record<Platform, { value: string; label: string }[]> = {
  windows: [{ value: "msi", label: ".msi" }],
  linux: [{ value: "deb", label: ".deb" }],
  macos: [{ value: "dmg", label: ".dmg" }],
};

// Mirrors bundle.rs's own generate_release check (non-empty, digits only) -- kept in sync
// with that Rust-side validation rather than introduced independently.
const isValidSteamAppId = (appId: string) => /^[0-9]+$/.test(appId.trim());

function ConfigureView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { settings, updateSettings } = useSettings();
  const [availability, setAvailability] = useState<Record<string, boolean> | null>(null);
  const [installerAvailability, setInstallerAvailability] = useState<Record<
    string,
    InstallerAvailability
  > | null>(null);
  const [releaseInfo, setReleaseInfo] = useState({ name: "", version: "" });
  const [nameFromPackageJson, setNameFromPackageJson] = useState(false);
  const [versionFromPackageJson, setVersionFromPackageJson] = useState(false);
  const [openAccordionItems, setOpenAccordionItems] = useState<string[]>(["steam"]);
  const [showSteamAppIdError, setShowSteamAppIdError] = useState(false);
  const [webManifestInfo, setWebManifestInfo] = useState<WebManifestInfo | null>(null);
  const [useWebManifest, setUseWebManifest] = useState(true);
  const [androidAvailable, setAndroidAvailable] = useState<{
    available: boolean;
    reason: string | null;
  } | null>(null);
  const [detectedIconPath, setDetectedIconPath] = useState<string | null>(null);
  const [signingStatus, setSigningStatus] = useState<AndroidSigningStatus | null>(null);
  const [signingBusy, setSigningBusy] = useState(false);
  const [signingError, setSigningError] = useState<string | null>(null);
  const [showImportForm, setShowImportForm] = useState(false);
  const [importForm, setImportForm] = useState({
    keystorePath: "",
    keyAlias: "",
    storePassword: "",
    keyPassword: "",
  });
  const [iosAvailable, setIosAvailable] = useState<{
    available: boolean;
    reason: string | null;
  } | null>(null);
  const [iosSigningStatus, setIosSigningStatus] = useState<IosSigningStatus | null>(null);
  const [iosSigningBusy, setIosSigningBusy] = useState(false);
  const [iosSigningError, setIosSigningError] = useState<string | null>(null);
  const [showIosImportForm, setShowIosImportForm] = useState(false);
  const [iosImportForm, setIosImportForm] = useState({
    certificateP12Path: "",
    certificateP12Password: "",
    provisioningProfilePath: "",
    teamId: "",
  });

  // A direct navigation here (or a reload) with no source picked yet has
  // nothing to configure a release for — send the user back to pick one.
  useEffect(() => {
    if (!settings.sourceDir) {
      navigate({ to: "/" });
    }
  }, [settings.sourceDir, navigate]);

  // Real, live check ("is this actually distributable") that this exact machine can build
  // an installer for each platform — right host OS *and* its native tool actually
  // installed (WiX/hdiutil/dpkg-deb). Unlike the shell download, there's no way around
  // this: an installer can only ever be built on its own platform.
  useEffect(() => {
    checkInstallerAvailability([...PORTABLE_PLATFORMS]).then(setInstallerAvailability);
  }, []);

  // Real, live check ("is this actually distributable") -- unlike desktop's portable
  // bundling, Android packaging currently only runs on Linux/macOS (see
  // src-tauri/src/android.rs's own doc comment for why).
  useEffect(() => {
    checkAndroidAvailability().then(setAndroidAvailable);
  }, []);

  useEffect(() => {
    checkAndroidSigningStatus().then(setSigningStatus);
  }, []);

  // Same real, live check as Android, but iOS's own reason is genuinely permanent (only
  // true when Packmaster runs on macOS with Xcode + XcodeGen installed) -- see
  // src-tauri/src/ios.rs's own doc comment.
  useEffect(() => {
    checkIosAvailability().then(setIosAvailable);
  }, []);

  useEffect(() => {
    checkIosSigningStatus().then(setIosSigningStatus);
  }, []);

  async function handleGenerateKeystore() {
    setSigningBusy(true);
    setSigningError(null);
    try {
      setSigningStatus(await generateAndroidKeystore());
    } catch (error) {
      setSigningError(String(error));
    } finally {
      setSigningBusy(false);
    }
  }

  async function handleImportKeystore() {
    setSigningBusy(true);
    setSigningError(null);
    try {
      setSigningStatus(
        await importAndroidKeystore(
          importForm.keystorePath,
          importForm.keyAlias,
          importForm.storePassword,
          importForm.keyPassword,
        ),
      );
      setShowImportForm(false);
      setImportForm({ keystorePath: "", keyAlias: "", storePassword: "", keyPassword: "" });
    } catch (error) {
      setSigningError(String(error));
    } finally {
      setSigningBusy(false);
    }
  }

  async function handleClearSigning() {
    setSigningBusy(true);
    setSigningError(null);
    try {
      await clearAndroidSigning();
      setSigningStatus({ configured: false, keystorePath: null, keyAlias: null });
      if (settings.mobile.advanced.releaseSigningEnabled) {
        updateSettings({
          mobile: {
            ...settings.mobile,
            advanced: { ...settings.mobile.advanced, releaseSigningEnabled: false },
          },
        });
      }
    } catch (error) {
      setSigningError(String(error));
    } finally {
      setSigningBusy(false);
    }
  }

  async function handlePickKeystoreFile() {
    const picked = await open({ multiple: false, directory: false });
    if (typeof picked === "string") {
      setImportForm((form) => ({ ...form, keystorePath: picked }));
    }
  }

  // No handleGenerateIosCertificate -- unlike Android, an Apple Distribution certificate must
  // be countersigned by Apple itself, so only import exists here (see ios-signing.ts's own
  // comment).
  async function handleImportIosSigning() {
    setIosSigningBusy(true);
    setIosSigningError(null);
    try {
      setIosSigningStatus(
        await importIosSigning(
          iosImportForm.certificateP12Path,
          iosImportForm.certificateP12Password,
          iosImportForm.provisioningProfilePath,
          iosImportForm.teamId,
        ),
      );
      setShowIosImportForm(false);
      setIosImportForm({
        certificateP12Path: "",
        certificateP12Password: "",
        provisioningProfilePath: "",
        teamId: "",
      });
    } catch (error) {
      setIosSigningError(String(error));
    } finally {
      setIosSigningBusy(false);
    }
  }

  async function handleClearIosSigning() {
    setIosSigningBusy(true);
    setIosSigningError(null);
    try {
      await clearIosSigning();
      setIosSigningStatus({ configured: false, certificateP12Path: null, teamId: null });
      if (settings.mobile.iosAdvanced.releaseSigningEnabled) {
        updateSettings({
          mobile: {
            ...settings.mobile,
            iosAdvanced: { ...settings.mobile.iosAdvanced, releaseSigningEnabled: false },
          },
        });
      }
    } catch (error) {
      setIosSigningError(String(error));
    } finally {
      setIosSigningBusy(false);
    }
  }

  async function handlePickIosCertificateFile() {
    const picked = await open({ multiple: false, directory: false });
    if (typeof picked === "string") {
      setIosImportForm((form) => ({ ...form, certificateP12Path: picked }));
    }
  }

  async function handlePickIosProvisioningProfileFile() {
    const picked = await open({ multiple: false, directory: false });
    if (typeof picked === "string") {
      setIosImportForm((form) => ({ ...form, provisioningProfilePath: picked }));
    }
  }

  // Real, live check ("is this actually distributable") against the targeted engine
  // release's actual player packages — not assumed just because it's a supported platform.
  // Re-run whenever the Steam or MCP toggle changes: each picks a different package.
  useEffect(() => {
    checkShellAvailability(
      [...PORTABLE_PLATFORMS],
      settings.plugins.steam.enabled,
      settings.plugins.mcp.enabled,
    ).then(setAvailability);
  }, [settings.plugins.steam.enabled, settings.plugins.mcp.enabled]);

  // Derives name/version for this exact source folder. package.json's own value always wins
  // when present, for both fields — a developer bumping it (or renaming their package)
  // between builds shouldn't have to notice and re-type it here, and the field becomes
  // read-only below in that case so there's no illusion it can be edited from here at all.
  // With no package.json value, both fall back to whatever was remembered for this same
  // folder last time, and stay editable.
  //
  // Only re-derive when the folder itself changes — settings.releaseInfoByPath and
  // updateSettings are read via closure on purpose (this effect is what writes the former);
  // listing them would re-run this on every keystroke below and clobber in-progress edits.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see comment above
  useEffect(() => {
    const sourceDir = settings.sourceDir;
    if (!sourceDir) return;
    let cancelled = false;
    readParentPackageJson(sourceDir).then((pkg) => {
      if (cancelled) return;
      const remembered = settings.releaseInfoByPath[sourceDir];
      const next = {
        name: pkg?.name || remembered?.name || "",
        version: pkg?.version || remembered?.version || "",
      };
      setReleaseInfo(next);
      setNameFromPackageJson(Boolean(pkg?.name));
      setVersionFromPackageJson(Boolean(pkg?.version));
      updateSettings({ releaseInfoByPath: { ...settings.releaseInfoByPath, [sourceDir]: next } });
    });
    return () => {
      cancelled = true;
    };
  }, [settings.sourceDir]);

  // Whether a project has its own web app manifest is a per-project fact, not a persisted
  // global preference (see settings.ts's MobileSettings comment) -- re-derived fresh every
  // time the source folder changes, defaulting the switch to "on" whenever one is found,
  // exactly as requested. The user can still flip it off within this session (e.g. to type
  // manual overrides even though a manifest exists), it just isn't remembered afterward.
  useEffect(() => {
    const sourceDir = settings.sourceDir;
    if (!sourceDir) return;
    let cancelled = false;
    readWebManifest(sourceDir).then((manifest) => {
      if (cancelled) return;
      setWebManifestInfo(manifest);
      setUseWebManifest(Boolean(manifest));
    });
    return () => {
      cancelled = true;
    };
  }, [settings.sourceDir]);

  // Same auto-detect default as bundle.rs's own `resolve_icon_path` -- an `icon.png` sitting
  // directly in the build output, shown here (not silently applied) so it's obvious an icon
  // is already going to be used even before an explicit one is ever picked.
  useEffect(() => {
    const sourceDir = settings.sourceDir;
    if (!sourceDir) return;
    let cancelled = false;
    const separator = sourceDir.includes("\\") ? "\\" : "/";
    const candidate = `${sourceDir}${sourceDir.endsWith(separator) ? "" : separator}icon.png`;
    exists(candidate).then((found) => {
      if (!cancelled) setDetectedIconPath(found ? candidate : null);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.sourceDir]);

  const updateReleaseInfo = (patch: Partial<{ name: string; version: string }>) => {
    if (!settings.sourceDir) return;
    const next = { ...releaseInfo, ...patch };
    setReleaseInfo(next);
    updateSettings({
      releaseInfoByPath: { ...settings.releaseInfoByPath, [settings.sourceDir]: next },
    });
  };

  if (!settings.sourceDir) return null;

  const unavailablePlatforms = PORTABLE_PLATFORMS.filter((p) => availability?.[p] === false);
  const steamAppIdInvalid =
    settings.plugins.steam.enabled && !isValidSteamAppId(settings.plugins.steam.appId);

  // Each mobile platform's own "advanced settings" section only makes sense once that
  // specific platform is enabled -- Android and iOS now have genuinely different override
  // fields (orientation vs. bundle ID), so each gets its own accordion item and its own
  // enabled flag rather than a single shared one.
  const androidEnabled = (androidAvailable?.available ?? true) && settings.mobile.android.enabled;
  const iosEnabled = (iosAvailable?.available ?? true) && settings.mobile.ios.enabled;
  const mobileAvailability: Record<
    MobilePlatform,
    { available: boolean; reason: string | null } | null
  > = {
    android: androidAvailable,
    ios: iosAvailable,
  };
  const manifestDriven = Boolean(webManifestInfo) && useWebManifest;
  const displayedAppName = manifestDriven
    ? webManifestInfo?.shortName || webManifestInfo?.name || ""
    : settings.mobile.advanced.appName;
  const displayedOrientation = manifestDriven
    ? ((webManifestInfo?.orientation as MobileOrientation | undefined) ?? "")
    : settings.mobile.advanced.orientation;

  const handleBrowseIcon = async () => {
    const path = await open({
      directory: false,
      multiple: false,
      title: t("configure.icon.browseTitle"),
      filters: [{ name: "PNG", extensions: ["png"] }],
    });
    if (typeof path === "string") {
      updateSettings({ icon: { path } });
    }
  };

  // The local MCP bridge exists in every desktop player (Windows, macOS, Linux), but not on
  // mobile, and the engine publishes no Steam + MCP package: the switch is unavailable (and
  // shown off) without a desktop output or with Steam on.
  const desktopSelected = PORTABLE_PLATFORMS.some(
    (p) => settings.portable[p] || settings.installers[p].enabled,
  );
  const steamEnabled = settings.plugins.steam.enabled;
  const mcpUnavailableReason = steamEnabled
    ? t("configure.mcp.steamConflict")
    : !desktopSelected
      ? t("configure.mcp.desktopOnly")
      : null;
  const mcpChecked = settings.plugins.mcp.enabled && !steamEnabled;

  const updateMods = (patch: Partial<typeof settings.mods>) =>
    updateSettings({ mods: { ...settings.mods, ...patch } });

  // A DLC is a project folder or a recorded .rovesmod file: two pickers, one list.
  const handleAddDlc = async (directory: boolean) => {
    const path = await open({
      directory,
      multiple: false,
      title: t("configure.mods.addDlcTitle"),
      filters: directory ? undefined : [{ name: ".rovesmod", extensions: ["rovesmod"] }],
    });
    if (typeof path === "string" && !settings.mods.dlc.includes(path)) {
      updateMods({ dlc: [...settings.mods.dlc, path] });
    }
  };

  const handleBrowseProjectDir = async () => {
    const path = await open({
      directory: true,
      multiple: false,
      title: t("configure.mods.projectDirTitle"),
    });
    if (typeof path === "string") {
      updateMods({ projectDir: path });
    }
  };

  const handleBrowseSplash = async () => {
    const path = await open({
      directory: false,
      multiple: false,
      title: t("configure.splash.browseTitle"),
      filters: [{ name: "JS/TS", extensions: ["ts", "tsx", "js", "jsx", "mjs", "mts"] }],
    });
    if (typeof path === "string") {
      updateSettings({ splash: { path } });
    }
  };

  const handleGenerateClick = () => {
    if (steamAppIdInvalid) {
      setShowSteamAppIdError(true);
      setOpenAccordionItems((current) =>
        current.includes("steam") ? current : [...current, "steam"],
      );
      return;
    }
    navigate({ to: "/generating" });
  };

  return (
    <div className="flex w-full max-w-4xl flex-col gap-6">
      <div className="space-y-3">
        <h1 className="page-title">{t("configure.title")}</h1>
        <p className="break-all text-sm text-muted-foreground">
          {t("configure.sourceLabel")}: <span className="font-mono">{settings.sourceDir}</span>{" "}
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => navigate({ to: "/" })}
          >
            {t("configure.changeSource")}
          </button>
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("configure.releaseInfo.title")}</CardTitle>
          <CardDescription>{t("configure.releaseInfo.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-[2fr_1fr]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="game-name">{t("configure.releaseInfo.nameLabel")}</Label>
              <Input
                id="game-name"
                value={releaseInfo.name}
                placeholder={t("configure.releaseInfo.namePlaceholder")}
                disabled={nameFromPackageJson}
                onChange={(e) => updateReleaseInfo({ name: e.target.value })}
              />
              {nameFromPackageJson && (
                <p className="text-muted-foreground text-xs">
                  {t("configure.releaseInfo.nameFromPackageJson")}
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="game-version">{t("configure.releaseInfo.versionLabel")}</Label>
              <Input
                id="game-version"
                value={releaseInfo.version}
                placeholder="1.0.0"
                disabled={versionFromPackageJson}
                onChange={(e) => updateReleaseInfo({ version: e.target.value })}
              />
              {versionFromPackageJson && (
                <p className="text-muted-foreground text-xs">
                  {t("configure.releaseInfo.versionFromPackageJson")}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t("configure.releaseInfo.iconLabel")}</Label>
            <p className="text-muted-foreground text-xs">
              {t("configure.releaseInfo.iconDescription")}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={handleBrowseIcon}>
                <Image />
                {t("configure.icon.browse")}
              </Button>
              {(settings.icon.path || detectedIconPath) && (
                <span className="truncate text-muted-foreground text-xs">
                  {settings.icon.path ?? detectedIconPath}
                </span>
              )}
              {settings.icon.path && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => updateSettings({ icon: { path: null } })}
                >
                  {t("configure.icon.clear")}
                </Button>
              )}
            </div>
            {!settings.icon.path && detectedIconPath && (
              <p className="text-muted-foreground text-xs">
                {t("configure.releaseInfo.iconAutoDetected")}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid items-start gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("configure.portable.title")}</CardTitle>
            <CardDescription>{t("configure.portable.description")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <div className="flex gap-3">
              {PORTABLE_PLATFORMS.map((p) => {
                const isAvailable = availability?.[p] ?? true;
                return (
                  <PlatformToggle
                    key={p}
                    platform={p}
                    label={t(`configure.portable.${p}`)}
                    selected={isAvailable && settings.portable[p]}
                    disabled={!isAvailable}
                    onSelectedChange={(selected) =>
                      updateSettings({ portable: { ...settings.portable, [p]: selected } })
                    }
                  />
                );
              })}
            </div>
            {unavailablePlatforms.length > 0 && (
              <p className="text-destructive flex items-center gap-1.5 text-xs">
                <WarningCircle className="size-3.5 shrink-0" weight="fill" />
                {t("configure.portable.shellUnavailable", {
                  platforms: unavailablePlatforms.map((p) => t(`system.${p}`)).join(", "),
                })}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("configure.installers.title")}</CardTitle>
            <CardDescription>{t("configure.installers.description")}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <div className="flex gap-3">
              {PORTABLE_PLATFORMS.map((p) => (
                <InstallerCard
                  key={p}
                  platform={p}
                  title={t(`configure.installers.${p}`)}
                  typeLabel={t("configure.installers.typeLabel")}
                  enabled={settings.installers[p].enabled}
                  onEnabledChange={(enabled) =>
                    updateSettings({
                      installers: {
                        ...settings.installers,
                        [p]: {
                          ...settings.installers[p],
                          enabled,
                          // Default to the one real format that exists per platform today, so
                          // enabling a card doesn't also require opening its (currently
                          // single-option) format picker just to get anything selected.
                          formats:
                            enabled && settings.installers[p].formats.length === 0
                              ? INSTALLER_FORMATS[p].map((f) => f.value)
                              : settings.installers[p].formats,
                        },
                      },
                    })
                  }
                  available={installerAvailability ? installerAvailability[p].available : null}
                  unavailableReason={installerAvailability ? installerAvailability[p].reason : null}
                  availableFormats={INSTALLER_FORMATS[p]}
                  formats={settings.installers[p].formats}
                  onFormatsChange={(formats) =>
                    updateSettings({
                      installers: {
                        ...settings.installers,
                        [p]: { ...settings.installers[p], formats },
                      },
                    })
                  }
                />
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("configure.mobile.title")}</CardTitle>
          <CardDescription>{t("configure.mobile.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex gap-3">
            {MOBILE_PLATFORMS.map((p) => (
              <MobilePlatformToggle
                key={p}
                platform={p}
                label={t(`configure.mobile.${p}`)}
                selected={(mobileAvailability[p]?.available ?? true) && settings.mobile[p].enabled}
                disabled={mobileAvailability[p] !== null && !mobileAvailability[p]?.available}
                onSelectedChange={(enabled) =>
                  updateSettings({ mobile: { ...settings.mobile, [p]: { enabled } } })
                }
              />
            ))}
          </div>
          {MOBILE_PLATFORMS.filter(
            (p) => mobileAvailability[p] && !mobileAvailability[p]?.available,
          ).map((p) => (
            <p key={p} className="text-destructive flex items-center gap-1.5 text-xs">
              <WarningCircle className="size-3.5 shrink-0" weight="fill" />
              {mobileAvailability[p]?.reason}
            </p>
          ))}

          {androidEnabled && (
            <Accordion className="gap-4">
              <AccordionItem
                value="mobile-advanced"
                className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
              >
                <AccordionTrigger>{t("configure.mobileAdvanced.title")}</AccordionTrigger>
                <AccordionContent className="flex flex-col gap-4">
                  <p className="text-muted-foreground text-sm">
                    {t("configure.mobileAdvanced.description")}
                  </p>

                  {webManifestInfo ? (
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <Label>{t("configure.mobileAdvanced.useWebManifestLabel")}</Label>
                        <p className="text-muted-foreground text-xs">
                          {t("configure.mobileAdvanced.useWebManifestFound", {
                            file: webManifestInfo.file,
                          })}
                        </p>
                      </div>
                      <Switch checked={useWebManifest} onCheckedChange={setUseWebManifest} />
                    </div>
                  ) : (
                    <p className="text-muted-foreground text-xs">
                      {t("configure.mobileAdvanced.useWebManifestNotFound")}
                    </p>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="mobile-app-name">
                      {t("configure.mobileAdvanced.appNameLabel")}
                    </Label>
                    <Input
                      id="mobile-app-name"
                      disabled={manifestDriven}
                      placeholder={t("configure.mobileAdvanced.appNamePlaceholder")}
                      value={displayedAppName}
                      onChange={(e) =>
                        updateSettings({
                          mobile: {
                            ...settings.mobile,
                            advanced: { ...settings.mobile.advanced, appName: e.target.value },
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="mobile-orientation">
                      {t("configure.mobileAdvanced.orientationLabel")}
                    </Label>
                    <Select
                      disabled={manifestDriven}
                      value={displayedOrientation}
                      onValueChange={(value) =>
                        updateSettings({
                          mobile: {
                            ...settings.mobile,
                            advanced: {
                              ...settings.mobile.advanced,
                              orientation: (value as MobileOrientation) ?? "",
                            },
                          },
                        })
                      }
                    >
                      <SelectTrigger id="mobile-orientation" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MOBILE_ORIENTATIONS.map((value) => (
                          <SelectItem key={value} value={value}>
                            {t(
                              `configure.mobileAdvanced.orientationOptions.${value.replace(/-/g, "_")}`,
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-3 border-t pt-4">
                    <div>
                      <Label>{t("configure.mobileAdvanced.signing.title")}</Label>
                      <p className="text-muted-foreground text-xs">
                        {t("configure.mobileAdvanced.signing.description")}
                      </p>
                    </div>

                    {signingStatus?.configured ? (
                      <>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-sm">
                              {t("configure.mobileAdvanced.signing.enableLabel")}
                            </p>
                            <p className="text-muted-foreground text-xs">
                              {t("configure.mobileAdvanced.signing.configuredAs", {
                                alias: signingStatus.keyAlias,
                              })}
                            </p>
                          </div>
                          <Switch
                            checked={settings.mobile.advanced.releaseSigningEnabled}
                            onCheckedChange={(checked) =>
                              updateSettings({
                                mobile: {
                                  ...settings.mobile,
                                  advanced: {
                                    ...settings.mobile.advanced,
                                    releaseSigningEnabled: checked,
                                  },
                                },
                              })
                            }
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={signingBusy}
                          onClick={handleClearSigning}
                          className="self-start"
                        >
                          {t("configure.mobileAdvanced.signing.remove")}
                        </Button>
                      </>
                    ) : showImportForm ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex gap-2">
                          <Input
                            readOnly
                            placeholder={t(
                              "configure.mobileAdvanced.signing.keystorePathPlaceholder",
                            )}
                            value={importForm.keystorePath}
                          />
                          <Button type="button" variant="outline" onClick={handlePickKeystoreFile}>
                            {t("configure.mobileAdvanced.signing.browse")}
                          </Button>
                        </div>
                        <Input
                          placeholder={t("configure.mobileAdvanced.signing.keyAliasPlaceholder")}
                          value={importForm.keyAlias}
                          onChange={(e) =>
                            setImportForm((f) => ({ ...f, keyAlias: e.target.value }))
                          }
                        />
                        <Input
                          type="password"
                          placeholder={t(
                            "configure.mobileAdvanced.signing.storePasswordPlaceholder",
                          )}
                          value={importForm.storePassword}
                          onChange={(e) =>
                            setImportForm((f) => ({ ...f, storePassword: e.target.value }))
                          }
                        />
                        <Input
                          type="password"
                          placeholder={t("configure.mobileAdvanced.signing.keyPasswordPlaceholder")}
                          value={importForm.keyPassword}
                          onChange={(e) =>
                            setImportForm((f) => ({ ...f, keyPassword: e.target.value }))
                          }
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              signingBusy ||
                              !importForm.keystorePath ||
                              !importForm.keyAlias ||
                              !importForm.storePassword ||
                              !importForm.keyPassword
                            }
                            onClick={handleImportKeystore}
                          >
                            {t("configure.mobileAdvanced.signing.confirmImport")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={signingBusy}
                            onClick={() => setShowImportForm(false)}
                          >
                            {t("configure.mobileAdvanced.signing.cancel")}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={signingBusy}
                          onClick={handleGenerateKeystore}
                        >
                          {signingBusy
                            ? t("configure.mobileAdvanced.signing.generating")
                            : t("configure.mobileAdvanced.signing.generate")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={signingBusy}
                          onClick={() => setShowImportForm(true)}
                        >
                          {t("configure.mobileAdvanced.signing.import")}
                        </Button>
                      </div>
                    )}

                    {signingError && (
                      <p className="text-destructive flex items-center gap-1.5 text-xs">
                        <WarningCircle className="size-3.5 shrink-0" weight="fill" />
                        {signingError}
                      </p>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          )}

          {iosEnabled && (
            <Accordion className="gap-4">
              <AccordionItem
                value="ios-advanced"
                className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
              >
                <AccordionTrigger>{t("configure.iosAdvanced.title")}</AccordionTrigger>
                <AccordionContent className="flex flex-col gap-4">
                  <p className="text-muted-foreground text-sm">
                    {t("configure.iosAdvanced.description")}
                  </p>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ios-app-name">{t("configure.iosAdvanced.appNameLabel")}</Label>
                    <Input
                      id="ios-app-name"
                      placeholder={t("configure.iosAdvanced.appNamePlaceholder")}
                      value={settings.mobile.iosAdvanced.appName}
                      onChange={(e) =>
                        updateSettings({
                          mobile: {
                            ...settings.mobile,
                            iosAdvanced: {
                              ...settings.mobile.iosAdvanced,
                              appName: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ios-bundle-id">
                      {t("configure.iosAdvanced.bundleIdLabel")}
                    </Label>
                    <Input
                      id="ios-bundle-id"
                      placeholder={t("configure.iosAdvanced.bundleIdPlaceholder")}
                      value={settings.mobile.iosAdvanced.bundleId}
                      onChange={(e) =>
                        updateSettings({
                          mobile: {
                            ...settings.mobile,
                            iosAdvanced: {
                              ...settings.mobile.iosAdvanced,
                              bundleId: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  </div>

                  <div className="flex flex-col gap-3 border-t pt-4">
                    <div>
                      <Label>{t("configure.iosAdvanced.signing.title")}</Label>
                      <p className="text-muted-foreground text-xs">
                        {t("configure.iosAdvanced.signing.description")}
                      </p>
                    </div>

                    {iosSigningStatus?.configured ? (
                      <>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="text-sm">
                              {t("configure.iosAdvanced.signing.enableLabel")}
                            </p>
                            <p className="text-muted-foreground text-xs">
                              {t("configure.iosAdvanced.signing.configuredAs", {
                                teamId: iosSigningStatus.teamId,
                              })}
                            </p>
                          </div>
                          <Switch
                            checked={settings.mobile.iosAdvanced.releaseSigningEnabled}
                            onCheckedChange={(checked) =>
                              updateSettings({
                                mobile: {
                                  ...settings.mobile,
                                  iosAdvanced: {
                                    ...settings.mobile.iosAdvanced,
                                    releaseSigningEnabled: checked,
                                  },
                                },
                              })
                            }
                          />
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={iosSigningBusy}
                          onClick={handleClearIosSigning}
                          className="self-start"
                        >
                          {t("configure.iosAdvanced.signing.remove")}
                        </Button>
                      </>
                    ) : showIosImportForm ? (
                      <div className="flex flex-col gap-2">
                        <div className="flex gap-2">
                          <Input
                            readOnly
                            placeholder={t(
                              "configure.iosAdvanced.signing.certificatePathPlaceholder",
                            )}
                            value={iosImportForm.certificateP12Path}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handlePickIosCertificateFile}
                          >
                            {t("configure.iosAdvanced.signing.browse")}
                          </Button>
                        </div>
                        <Input
                          type="password"
                          placeholder={t(
                            "configure.iosAdvanced.signing.certificatePasswordPlaceholder",
                          )}
                          value={iosImportForm.certificateP12Password}
                          onChange={(e) =>
                            setIosImportForm((f) => ({
                              ...f,
                              certificateP12Password: e.target.value,
                            }))
                          }
                        />
                        <div className="flex gap-2">
                          <Input
                            readOnly
                            placeholder={t(
                              "configure.iosAdvanced.signing.provisioningProfilePathPlaceholder",
                            )}
                            value={iosImportForm.provisioningProfilePath}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handlePickIosProvisioningProfileFile}
                          >
                            {t("configure.iosAdvanced.signing.browse")}
                          </Button>
                        </div>
                        <Input
                          placeholder={t("configure.iosAdvanced.signing.teamIdPlaceholder")}
                          value={iosImportForm.teamId}
                          onChange={(e) =>
                            setIosImportForm((f) => ({ ...f, teamId: e.target.value }))
                          }
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={
                              iosSigningBusy ||
                              !iosImportForm.certificateP12Path ||
                              !iosImportForm.provisioningProfilePath ||
                              !iosImportForm.teamId
                            }
                            onClick={handleImportIosSigning}
                          >
                            {t("configure.iosAdvanced.signing.confirmImport")}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={iosSigningBusy}
                            onClick={() => setShowIosImportForm(false)}
                          >
                            {t("configure.iosAdvanced.signing.cancel")}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <p className="text-muted-foreground text-xs">
                          {t("configure.iosAdvanced.signing.noGenerateExplanation")}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="self-start"
                          disabled={iosSigningBusy}
                          onClick={() => setShowIosImportForm(true)}
                        >
                          {t("configure.iosAdvanced.signing.import")}
                        </Button>
                      </div>
                    )}

                    {iosSigningError && (
                      <p className="text-destructive flex items-center gap-1.5 text-xs">
                        <WarningCircle className="size-3.5 shrink-0" weight="fill" />
                        {iosSigningError}
                      </p>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">{t("configure.advanced.title")}</h2>
        <Accordion
          className="gap-4"
          value={openAccordionItems}
          onValueChange={setOpenAccordionItems}
        >
          <AccordionItem
            value="steam"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.steam.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.steam.description")}</p>
              <div className="flex items-center justify-between gap-4">
                <Label>{t("configure.steam.enableLabel")}</Label>
                <Switch
                  checked={settings.plugins.steam.enabled}
                  onCheckedChange={(checked) =>
                    updateSettings({
                      plugins: {
                        steam: { ...settings.plugins.steam, enabled: checked },
                        // No Steam + MCP player package exists.
                        mcp: { enabled: checked ? false : settings.plugins.mcp.enabled },
                      },
                    })
                  }
                />
              </div>
              {settings.plugins.steam.enabled && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="steam-app-id">{t("configure.steam.appIdLabel")}</Label>
                  <p className="text-muted-foreground text-xs">
                    {t("configure.steam.appIdDescription")}
                  </p>
                  <Input
                    id="steam-app-id"
                    inputMode="numeric"
                    aria-invalid={showSteamAppIdError && steamAppIdInvalid}
                    placeholder={t("configure.steam.appIdPlaceholder")}
                    value={settings.plugins.steam.appId}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, "");
                      updateSettings({
                        plugins: {
                          ...settings.plugins,
                          steam: { ...settings.plugins.steam, appId: digitsOnly },
                        },
                      });
                    }}
                  />
                  {showSteamAppIdError && steamAppIdInvalid && (
                    <p className="text-destructive text-xs">{t("configure.steam.appIdError")}</p>
                  )}
                </div>
              )}
              <p className="text-muted-foreground text-sm">{t("configure.steam.apiHint")}</p>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem
            value="mcp"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.mcp.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.mcp.description")}</p>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="mcp-enabled">{t("configure.mcp.enableLabel")}</Label>
                <Switch
                  id="mcp-enabled"
                  checked={mcpChecked}
                  disabled={mcpUnavailableReason !== null}
                  onCheckedChange={(checked) =>
                    updateSettings({
                      plugins: { ...settings.plugins, mcp: { enabled: checked } },
                    })
                  }
                />
              </div>
              {mcpUnavailableReason && (
                <p className="text-muted-foreground text-xs">{mcpUnavailableReason}</p>
              )}
              <p className="text-muted-foreground text-xs">{t("configure.mcp.details")}</p>
              {mcpChecked && desktopSelected && (
                <Alert>
                  <WarningCircle />
                  <AlertDescription>{t("configure.mcp.warning")}</AlertDescription>
                </Alert>
              )}
            </AccordionContent>
          </AccordionItem>
          <AccordionItem
            value="content"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.content.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.content.description")}</p>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="content-layout">{t("configure.content.layoutLabel")}</Label>
                <Select
                  value={settings.content.layout}
                  onValueChange={(value) =>
                    updateSettings({
                      content: { ...settings.content, layout: value as "archive" | "files" },
                    })
                  }
                >
                  <SelectTrigger id="content-layout" className="w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="archive">{t("configure.content.layoutArchive")}</SelectItem>
                    <SelectItem value="files">{t("configure.content.layoutFiles")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="content-compression">
                  {t("configure.content.compressionLabel")}
                </Label>
                <Select
                  value={String(settings.content.compressionLevel)}
                  disabled={settings.content.layout === "files"}
                  onValueChange={(value) =>
                    updateSettings({
                      content: { ...settings.content, compressionLevel: Number(value) },
                    })
                  }
                >
                  <SelectTrigger id="content-compression" className="w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => (
                      <SelectItem key={level} value={String(level)}>
                        {level === 0
                          ? t("configure.content.compressionNone")
                          : level === 9
                            ? t("configure.content.compressionMax")
                            : String(level)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-muted-foreground text-xs">
                {t("configure.content.compressionHint")}
              </p>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="content-max-size">{t("configure.content.maxSizeLabel")}</Label>
                <Input
                  id="content-max-size"
                  type="number"
                  min={1}
                  step={1}
                  className="w-64"
                  disabled={settings.content.layout === "files"}
                  value={settings.content.maxArchiveSizeMb}
                  onChange={(event) => {
                    const mb = Math.floor(Number(event.target.value));
                    updateSettings({
                      content: {
                        ...settings.content,
                        maxArchiveSizeMb: Number.isFinite(mb) && mb >= 1 ? mb : 1,
                      },
                    });
                  }}
                />
              </div>
              <p className="text-muted-foreground text-xs">{t("configure.content.maxSizeHint")}</p>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem
            value="effects"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.effects.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.effects.description")}</p>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="precompile-effects">{t("configure.effects.enableLabel")}</Label>
                <Switch
                  id="precompile-effects"
                  checked={settings.content.precompileEffects}
                  onCheckedChange={(checked) =>
                    updateSettings({
                      content: { ...settings.content, precompileEffects: checked },
                    })
                  }
                />
              </div>
              <p className="text-muted-foreground text-xs">{t("configure.effects.hint")}</p>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem
            value="splash"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.splash.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.splash.description")}</p>
              <div className="flex flex-col gap-1.5">
                <Label>{t("configure.splash.fileLabel")}</Label>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={handleBrowseSplash}>
                    <File />
                    {t("common.browse")}
                  </Button>
                  <span className="truncate text-muted-foreground text-xs">
                    {settings.splash.path ?? t("configure.splash.none")}
                  </span>
                  {settings.splash.path && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => updateSettings({ splash: { path: null } })}
                    >
                      {t("configure.icon.clear")}
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-muted-foreground text-xs">{t("configure.splash.hint")}</p>
            </AccordionContent>
          </AccordionItem>
          <AccordionItem
            value="mods"
            className="rounded-xl border bg-card px-4 shadow-xs ring-1 ring-foreground/10"
          >
            <AccordionTrigger>{t("configure.mods.title")}</AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <p className="text-muted-foreground text-sm">{t("configure.mods.description")}</p>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="mods-allowed">{t("configure.mods.allowLabel")}</Label>
                <Switch
                  id="mods-allowed"
                  checked={settings.mods.allowMods}
                  onCheckedChange={(checked) => updateMods({ allowMods: checked })}
                />
              </div>
              <p className="text-muted-foreground text-xs">{t("configure.mods.allowHint")}</p>
              <div className="flex flex-col gap-1.5">
                <Label>{t("configure.mods.dlcLabel")}</Label>
                <p className="text-muted-foreground text-xs">{t("configure.mods.dlcHint")}</p>
                {settings.mods.dlc.length > 0 && (
                  <ul className="flex flex-col gap-1">
                    {settings.mods.dlc.map((path) => (
                      <li key={path} className="flex items-center gap-2">
                        <span className="flex-1 truncate font-mono text-xs">{path}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("configure.mods.removeDlc")}
                          onClick={() =>
                            updateMods({ dlc: settings.mods.dlc.filter((dlc) => dlc !== path) })
                          }
                        >
                          <X />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={() => handleAddDlc(true)}>
                    <FolderOpen />
                    {t("configure.mods.addDlcFolder")}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => handleAddDlc(false)}>
                    <File />
                    {t("configure.mods.addDlcFile")}
                  </Button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>{t("configure.mods.projectDirLabel")}</Label>
                <p className="text-muted-foreground text-xs">
                  {t("configure.mods.projectDirHint")}
                </p>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" onClick={handleBrowseProjectDir}>
                    <FolderOpen />
                    {t("common.browse")}
                  </Button>
                  <span className="truncate text-muted-foreground text-xs">
                    {settings.mods.projectDir ?? t("configure.mods.projectDirAuto")}
                  </span>
                  {settings.mods.projectDir && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => updateMods({ projectDir: null })}
                    >
                      {t("configure.icon.clear")}
                    </Button>
                  )}
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>

      {showSteamAppIdError && steamAppIdInvalid && (
        <Alert variant="destructive">
          <WarningCircle />
          <AlertTitle>{t("configure.errors.title")}</AlertTitle>
          <AlertDescription>{t("configure.steam.appIdError")}</AlertDescription>
        </Alert>
      )}

      <div className="sticky bottom-0 flex justify-end border-t border-border bg-background py-3">
        <Button type="button" size="lg" onClick={handleGenerateClick}>
          {t("configure.startButton")}
        </Button>
      </div>
    </div>
  );
}
