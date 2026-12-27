import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export function StubPage({
  icon,
  title,
  lead,
  note,
}: {
  icon: ReactNode;
  title: string;
  lead: string;
  note?: string;
}) {
  return (
    <div className="stub">
      <div className="stub-icon">{icon}</div>
      <h1 className="stub-title">{title}</h1>
      <p className="stub-lead">{lead}</p>
      {note && <p className="stub-note">{note}</p>}
      <Link className="btn-ghost" to="/">
        Back home
      </Link>
    </div>
  );
}
