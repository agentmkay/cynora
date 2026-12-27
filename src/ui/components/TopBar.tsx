import { StatusPill } from "./StatusPill";
import { SearchBox } from "./SearchBox";
import type { EngineStatus } from "../../engine/EngineManager";

export function TopBar({ engine }: { engine: EngineStatus }) {
  return (
    <header className="topbar">
      <SearchBox />
      <StatusPill engine={engine} />
    </header>
  );
}
