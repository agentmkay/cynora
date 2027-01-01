import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check } from "lucide-react";
import type { SystemInfo } from "../../api/types";
import { getSystemInfo } from "../../api/endpoints";
import type { EngineStatus } from "../../engine/EngineManager";
import type { UpdateStatus } from "../../main/updateChecker";
import { UPDATE_REPO } from "../../main/updateCheck";
import { Avatar } from "../components/avatars";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useProfiles } from "../../store/profiles";
import { PLAYBACK_RATES, useAppSettings } from "../../store/appSettings";
import { getRegisteredProgressStore } from "../../store/progressContract";
import { clearProfileWatched, countWatchedMarks } from "../../store/progress";
import { clearProfileSessions, countProfileSessions } from "../../store/watchSessions";
import { ACCENT_PRESETS, resolveAccent, isValidHexColor } from "../theme/accents";
import { BRAND } from "../theme/theme";
import { captureMode, captureReadyOnce } from "../capture";
import { QrSvg } from "../remote/QrSvg";
import type { RemoteStatus } from "../../main/remoteServer";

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
      <PlaybackPanel />
      <RemotePanel />
      <UpdatesPanel />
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
  // Watched marks and watch-time journal sessions count as history too: a
  // finished title keeps its badge until this Clear (resume points, marks and
  // sessions go together).
  const watchedCount = countWatchedMarks(activeProfile.id);
  const sessionCount = countProfileSessions(activeProfile.id);
  const historyBits = [
    resumeCount > 0
      ? `${resumeCount} resume ${resumeCount === 1 ? "point" : "points"}`
      : null,
    watchedCount > 0 ? `${watchedCount} watched` : null,
    sessionCount > 0
      ? `${sessionCount} watch ${sessionCount === 1 ? "session" : "sessions"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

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
            {historyBits
              ? `${historyBits} saved for ${activeProfile.name}. Clearing keeps the watchlist.`
              : "No watch history saved for this profile."}
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost danger"
          disabled={historyBits === ""}
          onClick={() => setConfirming(true)}
        >
          Clear
        </button>
      </div>
      {confirming && (
        <ConfirmDialog
          title="Clear watch history?"
          body={`Removes the resume points, watched marks and watch sessions ${BRAND.name} keeps for ${activeProfile.name} on this device. The engine's own watched state is not touched.`}
          confirmLabel="Clear history"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            if (progressStore && contractPoints) {
              for (const point of contractPoints) {
                progressStore.dismissResumePoint(activeProfile.id, point.id);
              }
            }
            resumeClear();
            clearProfileWatched(activeProfile.id);
            clearProfileSessions(activeProfile.id);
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

function PlaybackPanel() {
  const { activeProfile, setAutoPlayNext } = useProfiles();
  const { settings, update } = useAppSettings();

  if (!activeProfile) return null;

  return (
    <section className="panel">
      <h2 className="panel-title">Playback</h2>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Auto-play next episode</div>
          <div className="settings-pref-sub">
            When an episode is about to end, a short countdown offers the next one. Each profile
            keeps its own switch, so this one belongs to {activeProfile.name}.
          </div>
        </div>
        <button
          type="button"
          className={`switch${activeProfile.autoPlayNext ? " on" : ""}`}
          role="switch"
          aria-checked={activeProfile.autoPlayNext}
          aria-label="Auto-play next episode"
          onClick={() => setAutoPlayNext(activeProfile.id, !activeProfile.autoPlayNext)}
        >
          <span className="switch-knob" aria-hidden />
        </button>
      </div>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Default watch speed</div>
          <div className="settings-pref-sub">
            Every new playback starts at this speed. The speed button in the player changes the
            current video only.
          </div>
        </div>
      </div>
      <div className="speed-choices" role="radiogroup" aria-label="Default watch speed">
        {PLAYBACK_RATES.map((rate) => (
          <button
            key={rate}
            type="button"
            role="radio"
            aria-checked={settings.playbackRate === rate}
            className={`speed-choice${settings.playbackRate === rate ? " active" : ""}`}
            onClick={() => update({ playbackRate: rate })}
          >
            {rate}x
          </button>
        ))}
      </div>
    </section>
  );
}

// Phone pairing: the toggle owns the tiny LAN server. On, it shows the QR
// and the address; off (or quitting the app) disconnects every phone. The
// token is minted fresh every time pairing starts.
function RemotePanel() {
  const [bridge, setBridge] = useState<NonNullable<NonNullable<Window["cynora"]>["remote"]> | null>(null);
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const remote = window.cynora?.remote;
    if (!remote) return;
    setBridge(remote);
    let cancelled = false;
    void remote
      .get()
      .then((initial) => {
        if (!cancelled) setStatus(initial);
      })
      .catch(() => undefined);
    const unsubscribe = remote.onStatus((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Plain-browser preview has no remote bridge: the panel simply hides.
  if (!bridge) return null;

  const running = status?.running === true;
  const error = status?.running === false && status.error ? status.error : null;
  const clients = running ? status?.clients ?? 0 : 0;

  const toggle = async () => {
    setBusy(true);
    try {
      setStatus(await (running ? bridge.stop() : bridge.start()));
    } catch {
      // The push channel carries the fresh snapshot regardless.
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <h2 className="panel-title">Remote</h2>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">Pair phone</div>
          <div className="settings-pref-sub">
            {running
              ? "Scan the code with your phone camera. The remote lives on your Wi-Fi and nothing leaves it."
              : "Turn on to show a code your phone can scan. It gets a remote control over your own Wi-Fi; nothing leaves the house."}
          </div>
        </div>
        <button
          type="button"
          className={`switch${running ? " on" : ""}`}
          role="switch"
          aria-checked={running}
          aria-label="Pair phone"
          disabled={busy}
          onClick={() => void toggle()}
        >
          <span className="switch-knob" aria-hidden />
        </button>
      </div>
      {error ? <p className="remote-error">{error}</p> : null}
      {running && status?.url ? (
        <div className="remote-pair">
          <div className="remote-qr">
            <QrSvg text={status.url} />
          </div>
          <div className="remote-pair-text">
            <div className="settings-pref-name">Point your phone camera here</div>
            <div className="settings-pref-sub">Or open this address in the phone browser:</div>
            <code className="remote-url">{status.url}</code>
            <div className="settings-pref-sub remote-line">
              {clients === 0
                ? "No phones connected yet."
                : clients === 1
                  ? "1 phone connected."
                  : `${clients} phones connected.`}
            </div>
            <div className="settings-pref-sub remote-line">
              The pairing code changes every time you turn pairing back on. Pairing off, or quitting{" "}
              {BRAND.name}, disconnects all phones.
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function UpdatesPanel() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const { settings } = useAppSettings();

  useEffect(() => {
    const bridge = window.cynora?.updates;
    if (!bridge) return;
    let cancelled = false;
    void bridge
      .get()
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => undefined);
    const unsubscribe = bridge.onStatus((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Plain-browser preview has no update bridge: the panel simply hides.
  if (!status) return null;

  // The token field lives in Developer mode; this panel only reports check
  // status. A token saved while Developer mode is off gets a quiet hint
  // pointing there.
  const tokenHint = status.tokenPresent && !settings.developerMode;

  const checkNow = async () => {
    const bridge = window.cynora?.updates;
    if (!bridge) return;
    setBusy(true);
    try {
      setStatus(await bridge.checkNow());
    } catch {
      // Keep the last snapshot; the push channel delivers the fresh one.
    } finally {
      setBusy(false);
    }
  };

  const lastChecked = status.lastCheckedAt ? relativeAge(status.lastCheckedAt) : null;

  let name: string;
  let sub: string;
  if (status.state === "available" && status.releaseUrl) {
    name = "Update available: grab it from the releases page";
    sub = `Version ${status.latestVersion} is out (this install: ${status.currentVersion}).`;
  } else if (status.state === "unavailable" && status.reason === "blocked") {
    name = "Update check unavailable";
    sub = status.tokenPresent
      ? "The saved GitHub token was rejected. Paste a fresh one in Developer mode."
      : `The release repo is private, so update checks need a GitHub token with read access to ${UPDATE_REPO}. Add one in Developer mode; without one ${BRAND.name} stays silent.`;
  } else if (status.state === "unavailable") {
    name = "Couldn't check for updates";
    sub = "GitHub wasn't reachable (offline?). The check retries the next time Cynora starts.";
  } else if (status.state === "checking") {
    name = "Checking for updates…";
    sub = lastChecked ? `Last checked ${lastChecked}.` : "First check on this device.";
  } else if (status.state === "idle") {
    name = "No check yet";
    sub = "Cynora checks once a day when it starts.";
  } else {
    name = "You're up to date";
    sub = lastChecked
      ? `Last checked ${lastChecked}. Checks run once a day on launch.`
      : "Checks run once a day on launch.";
  }

  return (
    <section className="panel">
      <h2 className="panel-title">Updates</h2>
      <div className="settings-pref-row">
        <div className="settings-pref-text">
          <div className="settings-pref-name">{name}</div>
          <div className="settings-pref-sub">{sub}</div>
          {tokenHint ? (
            <div className="settings-pref-sub updates-token-note">
              A GitHub token is saved for update checks. Manage it in Developer mode.
            </div>
          ) : null}
        </div>
        {status.state === "available" && status.releaseUrl ? (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => void window.cynora?.updates?.openReleases()}
          >
            Open releases page
          </button>
        ) : (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => void checkNow()}>
            {busy ? "Checking…" : "Check now"}
          </button>
        )}
      </div>
    </section>
  );
}

function relativeAge(timestamp: number): string {
  const minutes = Math.round((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function DeveloperPanel({ engine }: { engine: EngineStatus }) {
  const { settings, update } = useAppSettings();
  const developerMode = settings.developerMode;
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [devInfo, setDevInfo] = useState<DevInfo | null>(null);
  // The update checker's GitHub token moved here: the paste field only shows
  // while developer mode is on.
  const [updatesStatus, setUpdatesStatus] = useState<UpdateStatus | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [tokenBusy, setTokenBusy] = useState(false);

  useEffect(() => {
    const bridge = window.cynora?.updates;
    if (!bridge) return;
    let cancelled = false;
    void bridge
      .get()
      .then((next) => {
        if (!cancelled) setUpdatesStatus(next);
      })
      .catch(() => undefined);
    const unsubscribe = bridge.onStatus((next) => {
      if (!cancelled) setUpdatesStatus(next);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const saveToken = async () => {
    const bridge = window.cynora?.updates;
    const token = tokenDraft.trim();
    if (!bridge || !token) return;
    setTokenBusy(true);
    try {
      setUpdatesStatus(await bridge.setToken(token));
      setTokenDraft("");
    } catch {
      // The push channel carries the result even when the call fails.
    } finally {
      setTokenBusy(false);
    }
  };

  const clearToken = async () => {
    const bridge = window.cynora?.updates;
    if (!bridge) return;
    setTokenBusy(true);
    try {
      setUpdatesStatus(await bridge.setToken(null));
    } catch {
      // Ignore; the push channel carries the result.
    } finally {
      setTokenBusy(false);
    }
  };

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
        <div className="settings-pref-row dev-token-row">
          <div className="settings-pref-text">
            <div className="settings-pref-name">GitHub token</div>
            <div className="settings-pref-sub">
              Optional. Lets update checks read the private releases; stored only on this device.
            </div>
            <div className="updates-token-row">
              <input
                className="field-input"
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Paste a GitHub token (optional)"
                value={tokenDraft}
                onChange={(event) => setTokenDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void saveToken();
                }}
              />
              <button
                type="button"
                className="btn-ghost"
                disabled={tokenBusy || !tokenDraft.trim()}
                onClick={() => void saveToken()}
              >
                Save
              </button>
              {updatesStatus?.tokenPresent ? (
                <button
                  type="button"
                  className="btn-ghost danger"
                  onClick={() => void clearToken()}
                  disabled={tokenBusy}
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {developerMode && (
        <div className="dev-details">
          <dl className="deflist">
            <dt>App version</dt>
            <dd>{devInfo?.appVersion ?? "unknown"}</dd>
            <dt>Engine version</dt>
            <dd>{info?.version ?? engine.version ?? "unknown"}</dd>
            <dt>Origin</dt>
            <dd>
              <code>{engine.origin ?? "unknown"}</code>
            </dd>
            <dt>Port</dt>
            <dd>{devInfo?.port ?? (engine.mode === "connect" ? "external" : "unknown")}</dd>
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
