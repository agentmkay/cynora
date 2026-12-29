// Library: the engine's films/series tabs (real fetch) plus the active
// profile's local watchlist. Posters take the per-profile watchlist toggle
// via the + button on hover (see PosterCard).

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  listLibraryFilters,
  listLibraryMovies,
  listLibraryShows,
  type LibraryListParams,
} from "../../api/endpoints";
import type { LibraryFilters, MediaItem, MediaKind } from "../../api/types";
import { PosterCard } from "../components/PosterCard";
import { Splash } from "../components/Splash";
import { useSlow } from "../useSlow";
import { useProfiles } from "../../store/profiles";
import { captureMode, captureReadyOnce, waitForImages } from "../capture";

type LibraryTab = "movies" | "shows" | "watchlist";
type SortKey = "added" | "title" | "year" | "rating";
type WatchlistChip = "all" | "movie" | "show";

const TABS: { id: LibraryTab; label: string }[] = [
  { id: "movies", label: "Films" },
  { id: "shows", label: "Series" },
  { id: "watchlist", label: "Watchlist" },
];

const WATCHLIST_CHIPS: { id: WatchlistChip; label: string }[] = [
  { id: "all", label: "All" },
  { id: "movie", label: "Films" },
  { id: "show", label: "Series" },
];

const SORTS: { id: SortKey; label: string }[] = [
  { id: "added", label: "Recently added" },
  { id: "title", label: "Title" },
  { id: "year", label: "Year" },
  { id: "rating", label: "Rating" },
];

interface EngineQueryState {
  items: MediaItem[] | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

function useLibraryQuery(
  tab: "movies" | "shows",
  sort: SortKey,
  genre: string | null,
): EngineQueryState {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    const params: LibraryListParams = { limit: 60, signal: controller.signal };
    if (sort === "title") {
      params.sort = "title";
      params.order = "asc";
    } else {
      params.sort = sort;
      params.order = "desc";
    }
    if (genre) params.genre = genre;
    const load = tab === "movies" ? listLibraryMovies(params) : listLibraryShows(params);
    load
      .then((page) => {
        setItems(page.items);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setItems(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => controller.abort();
  }, [tab, sort, genre, attempt]);

  return { items, error, loading, retry };
}

// The filters call reads every library item's details from TMDB (slow on a
// first run for a large library), so one result per media kind per session.
const filtersCache = new Map<MediaKind, LibraryFilters>();

function useLibraryFilters(media: MediaKind): LibraryFilters | null {
  const [filters, setFilters] = useState<LibraryFilters | null>(
    () => filtersCache.get(media) ?? null,
  );

  useEffect(() => {
    const cached = filtersCache.get(media);
    if (cached) {
      setFilters(cached);
      return;
    }
    const controller = new AbortController();
    setFilters(null);
    listLibraryFilters(media, controller.signal)
      .then((result) => {
        filtersCache.set(media, result);
        if (!controller.signal.aborted) setFilters(result);
      })
      .catch(() => {
        // No filters, no chips: the grid keeps working unfiltered.
      });
    return () => controller.abort();
  }, [media]);

  return filters;
}

function entryToItem(entry: {
  type: "movie" | "show";
  tmdbId: number;
  title: string;
  year: number | null;
  poster: string | null;
}): MediaItem {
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

export function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: LibraryTab =
    tabParam === "shows" || tabParam === "watchlist" ? tabParam : "movies";
  const [sort, setSort] = useState<SortKey>("added");
  const [genre, setGenre] = useState<string | null>(null);
  const [watchlistChip, setWatchlistChip] = useState<WatchlistChip>("all");
  const media = tab === "shows" ? "shows" : "movies";
  const engine = useLibraryQuery(media, sort, tab === "watchlist" ? null : genre);
  const filters = useLibraryFilters(media);
  const { activeProfile } = useProfiles();

  // Genre sets differ between films and series; a fresh tab starts unfiltered.
  useEffect(() => {
    setGenre(null);
  }, [tab]);

  const setTab = (next: LibraryTab) => {
    setSearchParams(next === "movies" ? {} : { tab: next }, { replace: true });
  };

  // Screenshot mode: settle each visited tab before the tour's shot fires.
  const watchlistReady = tab === "watchlist" && activeProfile !== null;
  useEffect(() => {
    if (!captureMode) return;
    if (tab === "watchlist") {
      if (!watchlistReady) return;
      void waitForImages().then(() => captureReadyOnce("library-watchlist"));
      return;
    }
    if (engine.loading) return;
    void waitForImages().then(() => captureReadyOnce("library"));
  }, [tab, watchlistReady, engine.loading]);

  const watchlistCount = activeProfile?.watchlist.length ?? 0;
  const genreOptions = tab === "watchlist" ? [] : filters?.genres ?? [];
  const showGenreChips = genreOptions.length > 0;

  return (
    <div className="library-page">
      <div className="library-head">
        <h2 className="section-title">Library</h2>
        <div className="tabbar" role="tablist" aria-label="Library sections">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`tab-btn${tab === id ? " active" : ""}`}
              onClick={() => setTab(id)}
            >
              {label}
              {id === "watchlist" && watchlistCount > 0 ? (
                <span className="tab-count">{watchlistCount}</span>
              ) : null}
            </button>
          ))}
        </div>
        {tab !== "watchlist" && (
          <label className="library-sort">
            <span className="sort-label">Sort</span>
            <select
              value={sort}
              aria-label="Sort library"
              onChange={(event) => setSort(event.target.value as SortKey)}
            >
              {SORTS.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {showGenreChips || tab === "watchlist" ? (
        <div className="library-chips" role="group" aria-label="Library filters">
          {showGenreChips ? (
            <>
              <button
                type="button"
                className={`chip${genre === null ? " active" : ""}`}
                aria-pressed={genre === null}
                onClick={() => setGenre(null)}
              >
                All
              </button>
              {genreOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`chip${genre === option.value ? " active" : ""}`}
                  aria-pressed={genre === option.value}
                  onClick={() => setGenre(genre === option.value ? null : option.value)}
                >
                  {option.name}
                  <span className="chip-count">{option.count}</span>
                </button>
              ))}
            </>
          ) : (
            WATCHLIST_CHIPS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                className={`chip${watchlistChip === id ? " active" : ""}`}
                aria-pressed={watchlistChip === id}
                onClick={() => setWatchlistChip(id)}
              >
                {label}
              </button>
            ))
          )}
        </div>
      ) : null}

      {tab === "watchlist" ? (
        <WatchlistTab chip={watchlistChip} />
      ) : (
        <EngineTab
          tab={tab}
          state={engine}
          genreName={genre ? (genreOptions.find((option) => option.value === genre)?.name ?? genre) : null}
        />
      )}
    </div>
  );
}

function EngineTab({
  tab,
  state,
  genreName,
}: {
  tab: "movies" | "shows";
  state: EngineQueryState;
  genreName: string | null;
}) {
  const slow = useSlow(state.loading);
  if (state.loading) {
    if (slow) {
      return (
        <div className="section-splash">
          <Splash variant="inline" size={92} label="Opening the library…" />
        </div>
      );
    }
    return (
      <div className="poster-grid" aria-hidden>
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className="skeleton-card">
            <div className="skeleton-poster" />
            <div className="skeleton-caption" />
          </div>
        ))}
      </div>
    );
  }

  if (state.error) {
    return (
      <div className="section-error">
        <span>The library could not be read. {state.error}</span>
        <button type="button" className="btn-ghost" onClick={state.retry}>
          Try again
        </button>
      </div>
    );
  }

  if ((state.items?.length ?? 0) === 0) {
    if (genreName) {
      return (
        <div className="empty">
          <h2 className="empty-title">No {genreName.toLowerCase()} {tab === "movies" ? "films" : "series"} here</h2>
          <p className="empty-copy">
            Nothing in the engine&rsquo;s library matches {genreName}. Another genre may have
            more.
          </p>
          <p className="empty-note">Titles you&rsquo;ve saved live on the Watchlist tab.</p>
        </div>
      );
    }
    return tab === "movies" ? (
      <div className="empty">
        <h2 className="empty-title">Your film library is empty</h2>
        <p className="empty-copy">
          Films land here once they&rsquo;re in the engine&rsquo;s library, so grab something and
          it&rsquo;ll show up.
        </p>
        <p className="empty-note">Titles you&rsquo;ve saved live on the Watchlist tab.</p>
      </div>
    ) : (
      <div className="empty">
        <h2 className="empty-title">No series here yet</h2>
        <p className="empty-copy">
          Series land here once they&rsquo;re in the engine&rsquo;s library, so grab something and
          it&rsquo;ll show up.
        </p>
        <p className="empty-note">Titles you&rsquo;ve saved live on the Watchlist tab.</p>
      </div>
    );
  }

  return (
    <div className="poster-grid">
      {state.items?.map((item) => (
        <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} />
      ))}
    </div>
  );
}

function WatchlistTab({ chip }: { chip: WatchlistChip }) {
  const { activeProfile } = useProfiles();
  const entries = (activeProfile?.watchlist ?? []).filter(
    (entry) => chip === "all" || entry.type === chip,
  );

  if (entries.length === 0) {
    return (
      <div className="empty">
        <h2 className="empty-title">
          {chip === "all" ? "Nothing saved yet" : `No ${chip === "movie" ? "films" : "series"} saved yet`}
        </h2>
        <p className="empty-copy">
          Hover any poster and tap the + to keep it here for later.
        </p>
        <p className="empty-note">The watchlist is per profile and lives on this device.</p>
      </div>
    );
  }

  return (
    <div className="poster-grid">
      {entries.map((entry) => (
        <PosterCard
          key={`${entry.type}-${entry.tmdbId}`}
          item={entryToItem(entry)}
        />
      ))}
    </div>
  );
}
