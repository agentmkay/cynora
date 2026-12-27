// Gates the app behind engine readiness. In Electron the status comes from the
// main process via preload; in a plain browser preview it polls the API.

import { useEffect, useState, type ReactNode } from "react";
import { engineOrigin, setEngineOrigin } from "../../api/client";
import { getSystemInfo } from "../../api/endpoints";
import type { EngineStatus } from "../../engine/EngineManager";
import { BRAND } from "../theme/theme";
import iconUrl from "../../renderer/assets/icon-256.png";

export function EngineGate({ children }: { children: (status: EngineStatus) => ReactNode }) {
  const [status, setStatus] = useState<EngineStatus | null>(null);

  useEffect(() => {
    const apply = (next: EngineStatus) => {
      // The API client must target the engine main knows about (spawn or connect).
      if (next.origin) setEngineOrigin(next.origin);
      setStatus(next);
    };

    const bridge = window.cynora;
    if (bridge) {
      let subscribed = true;
      void bridge.getEngineStatus().then((initial) => {
        if (subscribed) apply(initial);
      });
      const unsubscribe = bridge.onEngineStatus((next) => apply(next));
      return () => {
        subscribed = false;
        unsubscribe();
      };
    }

    // Browser preview fallback: poll /system/info directly.
    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const info = await getSystemInfo();
        if (!cancelled) {
          setStatus({
            state: "ready",
            origin: engineOrigin(),
            version: info.version,
            mode: "connect",
            binaryPath: null,
            dataDir: null,
            error: null,
          });
        }
      } catch {
        if (!cancelled) {
          setStatus({
            state: "error",
            origin: engineOrigin(),
            version: null,
            mode: null,
            binaryPath: null,
            dataDir: null,
            error: "The engine is not reachable",
          });
        }
      }
      if (!cancelled) timer = window.setTimeout(poll, 4_000);
    };
    void poll();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  if (!status || status.state === "starting") {
    return <Splash origin={status?.origin ?? null} />;
  }
  if (status.state !== "ready") {
    return <OfflinePanel status={status} />;
  }
  return <>{children(status)}</>;
}

function Splash({ origin }: { origin: string | null }) {
  return (
    <div className="gate">
      <img className="gate-icon" src={iconUrl} alt="" aria-hidden />
      <div className="gate-title">{BRAND.name}</div>
      <div className="gate-sub">Connecting to the local engine</div>
      {origin && <div className="gate-origin">{origin}</div>}
    </div>
  );
}

function OfflinePanel({ status }: { status: EngineStatus }) {
  const origin = status.origin ?? engineOrigin();
  return (
    <div className="gate">
      <img className="gate-icon" src={iconUrl} alt="" aria-hidden />
      <div className="gate-title">Engine offline</div>
      <div className="gate-sub">
        {BRAND.name} runs on a local Elementum engine. Start it, then retry.
        {status.error ? ` ${status.error}` : ""}
      </div>
      <div className="gate-steps">
        <div>
          1. Start the engine: <code>npm run engine:dev</code>
        </div>
        <div>
          2. Or point at one that is already running:{" "}
          <code>CYNORA_ENGINE_URL=http://127.0.0.1:62220 npm run dev</code>
        </div>
        <div>
          Waiting on <code>{origin}</code>
        </div>
      </div>
      <div className="gate-actions">
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    </div>
  );
}
