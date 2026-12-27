import { NavLink } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import type { MediaItem } from "../../api/types";
import { useProfiles } from "../../store/profiles";

export function PosterCard({ item }: { item: MediaItem }) {
  const { watchlistHas, watchlistAdd, watchlistRemove } = useProfiles();
  const saved = watchlistHas(item.type, item.tmdb_id);

  return (
    <div className="poster-card">
      <div className="poster-hit">
        <NavLink
          to={`/title/${item.type}/${item.tmdb_id}`}
          className="poster-link"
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
        <button
          type="button"
          className={`poster-add${saved ? " saved" : ""}`}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (saved) {
              watchlistRemove(item.type, item.tmdb_id);
            } else {
              watchlistAdd({
                type: item.type,
                tmdbId: item.tmdb_id,
                title: item.title,
                year: item.year,
                poster: item.poster,
              });
            }
          }}
        >
          {saved ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
        </button>
      </div>
    </div>
  );
}
