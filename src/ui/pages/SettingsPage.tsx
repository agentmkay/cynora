import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import type { SystemInfo } from "../../api/types";
import { getSystemInfo } from "../../api/endpoints";
import type { EngineStatus } from "../../engine/EngineManager";
import { Avatar } from "../components/avatars";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useProfiles } from "../../store/profiles";
import { useAppSettings } from "../../store/appSettings";
import { getRegisteredProgressStore } from "../../store/progressContract";
import { ACCENT_PRESETS, resolveAccent, isValidHexColor } from "../theme/accents";
import { BRAND } from "../theme/theme";
import { captureMode, captureReadyOnce } from "../capture";

export function SettingsPage({ engine }: { engine: EngineStatus }) {
  // Screenshot mode: settle the panels before the tour's shot fires.
  useEffect(() => {
    if (!captureMode) return;
    const timer = window.setTimeout(() => captureReadyOnce("settings"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="settings">
      <CynoraPanel />
      <AppearancePanel />
      <DeveloperPanel engine={engine} />
      <AboutPanel />
    </div>
  );
}

function CynoraPanel() {
  const { activeProfile, profiles, resumeClear } = useProfiles();
  const [confirming, setConfirming] = useState(false);
  const [storeTick, setStoreTick] = useState(0);
  const progressStore = activeProfile ? getRegisteredProgressStore() : null;
  const profileId = activeProfile?.id;

  // The registered progress store is the source of truth for watch history;
  // subscribe so the count updates while the panel is open.
  useEffect(() => {
    if (!progressStore) return;
    return progressStore.subscribe(() => setStoreTick((tick) => tick + 1));
  }, [progressStore, profileId]);
  void storeTick;

  if (!activeProfile) return null;

  const contractPoints = progressStore?.getResumePoints(activeProfile.id) ?? null;
  const resumeCount = contractPoints
    ? contractPoints.length
    : activeProfile.resumePoints.length;

  return (
    <section className="panel">
      <h2 className="panel-title">{BRAND.name}</h2>
      <div className="settings-profile-row">
        <Avatar id={activeProfile.avatarId} size={46} />
        <div className="settings-profile-text">
          <div className="settings-profile-name">{activeProfile.name}</div>
          <div className="settings-profile-sub">
            Active profile · {profiles.length} {profiles.length === 1 ? "profile" : "profiles"} on
            this device
          </div>
        </div>
        <div className="settings-profile-actions">
          <Link className="btn-ghost" to="/profile">
            Manage profiles
          </Link>
        </div>
      </div>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Watch history</div>
          <div className="settings-pref-sub">
            {resumeCount === 0
              ? "No resume points saved for this profile."
              : `${resumeCount} resume ${resumeCount === 1 ? "point" : "points"} saved for ${
                  activeProfile.name
                }. Clearing keeps the watchlist.`}
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost danger"
          disabled={resumeCount === 0}
          onClick={() => setConfirming(true)}
        >
          Clear
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Clear watch history?"
          body={`Removes the resume points ${BRAND.name} keeps for ${activeProfile.name} on this device. The engine's own watched state is not touched.`}
          confirmLabel="Clear history"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            if (progressStore && contractPoints) {
              for (const point of contractPoints) {
                progressStore.dismissResumePoint(activeProfile.id, point.id);
              }
            }
            resumeClear();
            setConfirming(false);
          }}
        />
      )}
    </section>
  );
}

function AppearancePanel() {
  const { settings, update } = useAppSettings();
  const active = resolveAccent(settings.accentId, settings.customAccent);
  const customValue =
    settings.customAccent && isValidHexColor(settings.customAccent)
      ? settings.customAccent
      : "#e0a63d";

  return (
    <section className="panel">
      <h2 className="panel-title">Appearance</h2>
      <div className="settings-pref-row accent-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Accent color</div>
          <div className="settings-pref-sub">
            Buttons, highlights, progress bars and the player on-screen display.
          </div>
        </div>
      </div>
      <div className="accent-swatches" role="radiogroup" aria-label="Accent color">
        {ACCENT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={settings.accentId === preset.id}
            aria-label={preset.label}
            title={preset.label}
            className={`accent-swatch${settings.accentId === preset.id ? " active" : ""}`}
            style={{ "--swatch": preset.accent } as React.CSSProperties}
            onClick={() => update({ accentId: preset.id })}
          >
            {settings.accentId === preset.id ? <Check size={14} strokeWidth={3} aria-hidden /> : null}
          </button>
        ))}
        <label
          className={`accent-swatch accent-swatch-custom${settings.accentId === "custom" ? " active" : ""}`}
          title="Custom color"
          style={{ "--swatch": customValue } as React.CSSProperties}
        >
          {settings.accentId === "custom" ? <Check size={14} strokeWidth={3} aria-hidden /> : null}
          <input
            type="color"
            value={customValue}
            aria-label="Custom accent color"
            onChange={(event) => update({ accentId: "custom", customAccent: event.target.value })}
          />
        </label>
      </div>
      <p className="settings-pref-sub accent-current">
        Current: {active.label} <span className="accent-hex">{active.accent}</span>
      </p>
    </section>
  );
}

function DeveloperPanel({ engine }: { engine: EngineStatus }) {
  const { settings, update } = useAppSettings();
  const developerMode = settings.developerMode;
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [devInfo, setDevInfo] = useState<DevInfo | null>(null);

  // Everything here is dev-only: the engine system info and the log tail are
  // fetched only while developer mode is on.
  useEffect(() => {
    if (!developerMode) return;
    const controller = new AbortController();
    getSystemInfo(controller.signal)
      .then((result) => {
        setInfo(result);
        setInfoError(null);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setInfoError(cause instanceof Error ? cause.message : String(cause));
        }
      });
    const loadDevInfo = () => {
      void window.cynora
        ?.getDevInfo()
        .then((result) => setDevInfo(result))
        .catch(() => setDevInfo(null));
    };
    loadDevInfo();
    const timer = window.setInterval(loadDevInfo, 5_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [developerMode]);

  return (
    <section className="panel">
      <h2 className="panel-title">Developer</h2>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Developer mode</div>
          <div className="settings-pref-sub">
            Engine internals, the log viewer and the debug status pill. Off, the app shows none of
            it.
          </div>
        </div>
        <button
          type="button"
          className={`switch${developerMode ? " on" : ""}`}
          role="switch"
          aria-checked={developerMode}
          aria-label="Developer mode"
          onClick={() => update({ developerMode: !developerMode })}
        >
          <span className="switch-knob" aria-hidden />
        </button>
      </div>

      {developerMode && (
        <div className="dev-details">
          <dl className="deflist">
            <dt>App version</dt>
            <dd>{devInfo?.appVersion ?? "—"}</dd>
            <dt>Engine version</dt>
            <dd>{info?.version ?? engine.version ?? "unknown"}</dd>
            <dt>Origin</dt>
            <dd>
              <code>{engine.origin ?? "unknown"}</code>
            </dd>
            <dt>Port</dt>
            <dd>{devInfo?.port ?? (engine.mode === "connect" ? "external" : "—")}</dd>
            <dt>Mode</dt>
            <dd>{engine.mode ?? "unknown"}</dd>
            <dt>Binary</dt>
            <dd>
              <code>{engine.binaryPath ?? "connect mode (external engine)"}</code>
            </dd>
            <dt>Data dir</dt>
            <dd>
              <code>{engine.dataDir ?? "external engine"}</code>
            </dd>
            <dt>Metadata language</dt>
            <dd>{info?.language ?? "unknown"}</dd>
            <dt>Kodi attached</dt>
            <dd>{info ? (info.kodi_connected ? "yes" : "no") : "unknown"}</dd>
            <dt>Settings source</dt>
            <dd>{info?.settings_source ?? "unknown"}</dd>
            <dt>Auth required</dt>
            <dd>{info ? (info.auth_required ? "yes" : "no") : "unknown"}</dd>
            <dt>Tracker</dt>
            <dd>
              {info?.tracker
                ? `${info.tracker.name} (${info.tracker.authorized ? "linked" : "not linked"})`
                : "none"}
            </dd>
          </dl>

          <div className="dev-log-head">
            <span className="settings-pref-name">Engine log</span>
            <code className="dev-log-path">{devInfo?.logPath ?? "unavailable outside the desktop app"}</code>
          </div>
          <pre className="dev-log" aria-label="Engine log tail">
            {devInfo?.logTail && devInfo.logTail.length > 0
              ? devInfo.logTail.join("\n")
              : "No engine log output yet."}
          </pre>
          {infoError && <p className="page-note">Engine system info unavailable. {infoError}</p>}
        </div>
      )}
    </section>
  );
}

function AboutPanel() {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    void window.cynora
      ?.getAppVersion()
      .then(setVersion)
      .catch(() => undefined);
  }, []);

  return (
    <section className="panel">
      <h2 className="panel-title">About</h2>
      <p className="about-copy">
        {BRAND.name} {version ?? ""} · {BRAND.tagline}
      </p>
      <p className="about-copy">
        Profiles, watchlists and resume points stay on this device.
      </p>
    </section>
  );
}
