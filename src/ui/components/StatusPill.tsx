import type { EngineStatus } from "../../engine/EngineManager";

export function StatusPill({ engine }: { engine: EngineStatus }) {
  const stateClass =
    engine.state === "ready" ? "" : engine.state === "starting" ? " starting" : " offline";
  const label =
    engine.state === "ready"
      ? `Engine v${engine.version ?? "??"}`
      : engine.state === "starting"
        ? "Engine starting"
        : "Engine offline";
  return (
    <div className={`status-pill${stateClass}`} title={engine.origin ?? undefined}>
      <span className="status-dot" aria-hidden />
      <span>{label}</span>
    </div>
  );
}
