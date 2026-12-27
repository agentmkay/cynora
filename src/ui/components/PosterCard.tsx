import { NavLink } from "react-router-dom";
import type { MediaItem } from "../../api/types";

export function PosterCard({ item }: { item: MediaItem }) {
  return (
    <NavLink
      to={`/title/${item.type}/${item.tmdb_id}`}
      className="poster-card"
      title={item.title}
    >
      <span className="poster-frame">
        {item.poster ? (
          <img
            className="poster-img"
            src={item.poster}
            alt={item.title}
            loading="lazy"
            draggable={false}
          />
        ) : (
          <span className="poster-fallback" aria-hidden>
            {item.title.slice(0, 1)}
          </span>
        )}
      </span>
      <span className="poster-caption">
        <span className="poster-title">{item.title}</span>
        {item.year ? <span className="poster-year">{item.year}</span> : null}
      </span>
    </NavLink>
  );
}
