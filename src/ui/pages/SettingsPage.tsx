import { useEffect, useState } from "react";
import { getSystemInfo } from "../../api/endpoints";
import type { SystemInfo } from "../../api/types";
import type { EngineStatus } from "../../engine/EngineManager";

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

  return (
    <div className="settings">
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
      <section className="panel">
        <h2 className="panel-title">About</h2>
        <p className="about-copy">
          Wave one: app shell, engine sidecar and the live catalog. The player, detail pages,
          profiles and library management follow in wave two.
        </p>
      </section>
    </div>
  );
}
