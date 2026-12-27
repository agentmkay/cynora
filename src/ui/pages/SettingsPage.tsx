import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getSystemInfo } from "../../api/endpoints";
import type { SystemInfo } from "../../api/types";
import type { EngineStatus } from "../../engine/EngineManager";
import { Avatar } from "../components/avatars";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useProfiles } from "../../store/profiles";
import { getRegisteredProgressStore } from "../../store/progressContract";
import { BRAND } from "../theme/theme";
import { captureMode, captureReadyOnce } from "../capture";

export function SettingsPage({ engine }: { engine: EngineStatus }) {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getSystemInfo(controller.signal)
      .then((result) => setInfo(result))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!captureMode) return;
    const timer = window.setTimeout(() => captureReadyOnce("settings"), 350);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="settings">
      <CynoraPanel />
      <EnginePanel engine={engine} info={info} error={error} />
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

function EnginePanel({
  engine,
  info,
  error,
}: {
  engine: EngineStatus;
  info: SystemInfo | null;
  error: string | null;
}) {
  return (
    <section className="panel">
      <h2 className="panel-title">Engine</h2>
      <dl className="deflist">
        <dt>Origin</dt>
        <dd>
          <code>{engine.origin ?? "unknown"}</code>
        </dd>
        <dt>Mode</dt>
        <dd>{engine.mode ?? "unknown"}</dd>
        <dt>Version</dt>
        <dd>{info?.version ?? engine.version ?? "unknown"}</dd>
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
      {error && <p className="page-note">System info unavailable. {error}</p>}
    </section>
  );
}

function AboutPanel() {
  return (
    <section className="panel">
      <h2 className="panel-title">About</h2>
      <p className="about-copy">
        Wave two: local profiles, continue watching, the profile watchlist and the library
        tabs. The player and full detail pages complete the wave.
      </p>
    </section>
  );
}
