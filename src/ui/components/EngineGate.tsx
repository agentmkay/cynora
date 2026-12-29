// Gates the app behind engine readiness. In Electron the status comes from the
// main process via preload; in a plain browser preview it polls the API.

import { useEffect, useState, type ReactNode } from "react";
import { engineOrigin, setEngineOrigin } from "../../api/client";
import { getSystemInfo } from "../../api/endpoints";
import type { EngineStatus } from "../../engine/EngineManager";
import { useDeveloperMode } from "../../store/appSettings";
import { BRAND } from "../theme/theme";
import { Splash } from "./Splash";
import iconUrl from "../../renderer/assets/icon-256.png";

export function EngineGate({ children }: { children: (status: EngineStatus) => ReactNode }) {
  const [status, setStatus] = useState<EngineStatus | null>(null);
  // Hand-off: when the engine first answers, the splash keeps covering the
  // app for one fade-out beat (.splash-leave) instead of hard-cutting into
  // home. The overlay renders in the same commit as the app, so there is no
  // flash of bare content underneath. No artificial delay: the fade starts
  // the moment the engine is actually ready.
  const readyNow = status?.state === "ready";
  const [leaveDone, setLeaveDone] = useState(false);
  useEffect(() => {
    if (!readyNow || leaveDone) return;
    // StrictMode's first run schedules and its cleanup clears; the second
    // run must schedule again, so no instance ref-guard here.
    const timer = window.setTimeout(() => setLeaveDone(true), 560);
    return () => window.clearTimeout(timer);
  }, [readyNow, leaveDone]);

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
    return <GateSplash origin={status?.origin ?? null} firstRun={status?.firstRun === true} />;
  }
  if (status.state !== "ready") {
    return <OfflinePanel status={status} />;
  }
  return (
    <>
      {children(status)}
      {readyNow && !leaveDone ? (
        <div className="splash-leave" aria-hidden>
          <Splash
            variant="full"
            label={status.firstRun === true ? "Setting up Cynora…" : "Starting Cynora…"}
          />
        </div>
      ) : null}
    </>
  );
}

function GateSplash({ origin, firstRun }: { origin: string | null; firstRun: boolean }) {
  const developerMode = useDeveloperMode();
  return (
    <Splash
      variant="full"
      label={firstRun ? "Setting up Cynora…" : "Starting Cynora…"}
      sub={
        firstRun
          ? "First launch: this can take a minute"
          : developerMode && origin
            ? origin
            : undefined
      }
    />
  );
}

function OfflinePanel({ status }: { status: EngineStatus }) {
  const origin = status.origin ?? engineOrigin();
  const spawnMode = status.mode === "spawn";
  return (
    <div className="gate">
      <img className="gate-icon" src={iconUrl} alt="" aria-hidden />
      <div className="gate-title">Engine offline</div>
      <div className="gate-sub">
        {spawnMode
          ? `${BRAND.name} could not start its local engine.`
          : `${BRAND.name} runs on a local Elementum engine. Start it, then retry.`}
        {status.error ? ` ${status.error}` : ""}
      </div>
      {spawnMode ? (
        <div className="gate-steps">
          <div>1. Quit {BRAND.name} completely (Cmd+Q).</div>
          <div>2. Open it again; the engine restarts by itself.</div>
          <div>
            3. Still failing? Remove the engine data folder and reopen (macOS:{" "}
            <code>~/Library/Application Support/{BRAND.name}/engine</code>, Windows:{" "}
            <code>%APPDATA%\{BRAND.name}\engine</code>).
          </div>
        </div>
      ) : (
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
      )}
      <div className="gate-actions">
        <button type="button" className="btn-primary" onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    </div>
  );
}
