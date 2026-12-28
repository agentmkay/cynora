import { SearchBox } from "./SearchBox";
import { StatusPill } from "./StatusPill";
import { useDeveloperMode } from "../../store/appSettings";
import type { EngineStatus } from "../../engine/EngineManager";

/** Top bar: drag spacer on the left, search (and the dev-only engine pill) on
 * the right. Search lives here now — Netflix style, expanded by "/". */
export function TopBar({ engine }: { engine: EngineStatus }) {
  const developerMode = useDeveloperMode();
  return (
    <header className="topbar">
      <div className="topbar-spacer" />
      {developerMode && <StatusPill engine={engine} />}
      <SearchBox />
    </header>
  );
}
