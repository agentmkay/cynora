// "My List" rail on home: the active profile's watchlist, newest saves
// first, rendered with the same PosterCard language as every other rail
// (click opens the title page, hover + doubles as remove). Hidden entirely
// while empty — a fresh profile gets hero + catalog rails without a dead
// placeholder row; the Library > Watchlist tab carries the "nothing saved
// yet" empty state.

import type { MediaItem } from "../../api/types";
import { useProfiles } from "../../store/profiles";
import type { WatchlistEntry } from "../../store/profilesTypes";
import { PosterCard } from "./PosterCard";
import { ScrollRow } from "./ScrollRow";

function entryToItem(entry: WatchlistEntry): MediaItem {
  return {
    type: entry.type,
    tmdb_id: entry.tmdbId,
    title: entry.title,
    year: entry.year,
    poster: entry.poster,
    backdrop: null,
    overview: "",
    rating: 0,
    genres: [],
  };
}

export function MyListSection() {
  const { activeProfile } = useProfiles();
  const entries = activeProfile?.watchlist ?? [];
  if (entries.length === 0) return null;

  return (
    <section className="section mylist-section" aria-label="My List">
      <div className="section-head">
        <h2 className="section-title">My List</h2>
        <span className="section-count">{entries.length}</span>
      </div>
      <ScrollRow ariaLabel="My List">
        {entries.map((entry) => (
          <PosterCard
            key={`${entry.type}-${entry.tmdbId}`}
            item={entryToItem(entry)}
            rail
            quickInfo
          />
        ))}
      </ScrollRow>
    </section>
  );
}
