import type { EngineStatus } from "../../engine/EngineManager";

/** Dev-only engine pill (revealed by developer mode). Shows the engine
 * version and port when ready; never rendered in the normal UI. */
export function StatusPill({ engine }: { engine: EngineStatus }) {
  const stateClass =
    engine.state === "ready" ? "" : engine.state === "starting" ? " starting" : " offline";
  let port: number | null = null;
  if (engine.origin) {
    try {
      port = new URL(engine.origin).port ? Number(new URL(engine.origin).port) : null;
    } catch {
      port = null;
    }
  }
  const label =
    engine.state === "ready"
      ? `engine v${engine.version ?? "??"}${port ? ` · :${port}` : ""}`
      : engine.state === "starting"
        ? "Starting Cynora…"
        : "engine offline";
  return (
    <div className={`status-pill${stateClass}`} title={engine.origin ?? undefined}>
      <span className="status-dot" aria-hidden />
      <span>{label}</span>
    </div>
  );
}
