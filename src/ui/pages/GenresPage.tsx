// Genre explorer: browse the engine's TMDB catalogs by genre. The engine
// filters server-side (the `by_genre` lists take a TMDB genre id), so every
// grid here is a real catalog page, paged exactly as the engine returns it.

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  listMovieGenres,
  listMovies,
  listShowGenres,
  listShows,
} from "../../api/endpoints";
import type { Genre, MediaItem, MediaKind } from "../../api/types";
import { PosterCard } from "../components/PosterCard";
import { Splash } from "../components/Splash";
import { useSlow } from "../useSlow";

const PAGE_LIMIT = 24;

const KINDS: { id: MediaKind; label: string }[] = [
  { id: "movies", label: "Films" },
  { id: "shows", label: "Series" },
];

// TMDB genre lists are static: one fetch per kind per session is enough.
const genreCache = new Map<MediaKind, Genre[]>();

function fetchGenres(kind: MediaKind): Promise<Genre[]> {
  const cached = genreCache.get(kind);
  if (cached) return Promise.resolve(cached);
  const load = kind === "movies" ? listMovieGenres() : listShowGenres();
  return load.then((genres) => {
    genreCache.set(kind, genres);
    return genres;
  });
}

function genresFor(kind: MediaKind): Genre[] | null {
  return genreCache.get(kind) ?? null;
}

/** A genre id the current kind actually knows, or null while unknown. */
function validGenre(kind: MediaKind, genre: number | null): number | null {
  if (genre === null) return null;
  const list = genresFor(kind);
  return list && list.some((entry) => entry.id === genre) ? genre : null;
}

interface GenresState {
  genres: Genre[] | null;
  error: string | null;
  retry: () => void;
}

function useGenres(kind: MediaKind): GenresState {
  // Keyed by kind: on a kind switch the old kind's list must not answer for
  // the new one, even for the render before the fresh list lands.
  const [state, setState] = useState<{ kind: MediaKind; genres: Genre[] } | null>(() => {
    const cached = genresFor(kind);
    return cached ? { kind, genres: cached } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const cached = genresFor(kind);
    if (cached) {
      setState({ kind, genres: cached });
      setError(null);
      return;
    }
    const controller = new AbortController();
    setState(null);
    setError(null);
    fetchGenres(kind)
      .then((list) => {
        if (controller.signal.aborted) return;
        setState({ kind, genres: list });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => controller.abort();
  }, [kind, attempt]);

  return {
    genres: state && state.kind === kind ? state.genres : null,
    error,
    retry,
  };
}

interface GenrePageState {
  items: MediaItem[] | null;
  totalPages: number;
  totalResults: number | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

function useGenrePage(kind: MediaKind, genre: number | null, page: number): GenrePageState {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [totalResults, setTotalResults] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  // True on mount: the first catalog fetch is always pending.
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    // Every query change (kind, genre, page) shows a fresh skeleton — a stale
    // grid from the previous query must never linger underneath.
    setItems(null);
    setTotalPages(0);
    setTotalResults(null);
    setLoading(true);
    setError(null);
    if (genre === null) return;
    const params = { genre, page, limit: PAGE_LIMIT, signal: controller.signal };
    const load = kind === "movies" ? listMovies("by_genre", params) : listShows("by_genre", params);
    load
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems(result.items);
        setTotalPages(result.total_pages);
        setTotalResults(result.total_results);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setItems(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => controller.abort();
  }, [kind, genre, page, attempt]);

  return { items, totalPages, totalResults, error, loading, retry };
}

export function GenresPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const kind: MediaKind = searchParams.get("kind") === "shows" ? "shows" : "movies";
  const genreParam = Number(searchParams.get("genre"));
  const wantedGenre = Number.isInteger(genreParam) && genreParam > 0 ? genreParam : null;
  const pageParam = Number(searchParams.get("page"));
  const page = Number.isInteger(pageParam) && pageParam > 1 ? pageParam : 1;

  const genreState = useGenres(kind);
  const genre = validGenre(kind, wantedGenre);
  const pageState = useGenrePage(kind, genre, page);
  const slow = useSlow(pageState.loading);

  // Keep a genre picked: the first of the kind's list when the URL carries
  // none or one the other kind doesn't know (e.g. after a kind switch).
  useEffect(() => {
    const list = genreState.genres;
    const first = list?.[0];
    if (!first) return;
    if (wantedGenre !== null && list.some((entry) => entry.id === wantedGenre)) return;
    setSearchParams({ kind, genre: String(first.id) }, { replace: true });
  }, [genreState.genres, wantedGenre, kind, setSearchParams]);

  // Fresh content starts at the top of the scroll area.
  useEffect(() => {
    const content = document.querySelector(".content");
    if (content instanceof HTMLElement) content.scrollTo({ top: 0 });
  }, [kind, genre, page]);

  const setQuery = (next: { kind?: MediaKind; genre?: number | null; page?: number }) => {
    const nextKind = next.kind ?? kind;
    const nextGenre =
      "genre" in next
        ? next.genre
        : validGenre(nextKind, wantedGenre) ?? genresFor(nextKind)?.[0]?.id ?? null;
    const params: Record<string, string> = {};
    if (nextKind !== "movies") params.kind = nextKind;
    if (nextGenre !== null) params.genre = String(nextGenre);
    const nextPage = next.page ?? 1;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params);
  };

  const selected = genreState.genres?.find((entry) => entry.id === genre) ?? null;
  const countLabel =
    pageState.totalResults !== null && selected
      ? `${selected.name} · ${pageState.totalResults.toLocaleString("en-GB")} titles`
      : selected
        ? selected.name
        : null;

  return (
    <div className="library-page genres-page">
      <div className="library-head">
        <h2 className="section-title">Genres</h2>
        <div className="tabbar" role="tablist" aria-label="Browse films or series">
          {KINDS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={kind === id}
              className={`tab-btn${kind === id ? " active" : ""}`}
              onClick={() => setQuery({ kind: id })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {genreState.error ? (
        <div className="section-error">
          <span>The genre list could not be read. {genreState.error}</span>
          <button type="button" className="btn-ghost" onClick={genreState.retry}>
            Try again
          </button>
        </div>
      ) : genreState.genres && genreState.genres.length > 0 ? (
        <div className="library-chips genre-chips" role="group" aria-label="Pick a genre">
          {genreState.genres.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className={`chip${genre === entry.id ? " active" : ""}`}
              aria-pressed={genre === entry.id}
              onClick={() => setQuery({ genre: entry.id })}
            >
              {entry.name}
            </button>
          ))}
        </div>
      ) : null}

      {countLabel ? <div className="genres-meta">{countLabel}</div> : null}

      <GridState
        genre={genre}
        page={page}
        state={pageState}
        slow={slow}
        onGoTo={(next) => setQuery({ page: Math.max(1, next) })}
      />
    </div>
  );
}

function GridState({
  genre,
  page,
  state,
  slow,
  onGoTo,
}: {
  genre: number | null;
  page: number;
  state: GenrePageState;
  slow: boolean;
  onGoTo: (next: number) => void;
}) {
  if (genre === null && !state.error) {
    return (
      <div className="section-splash">
        <Splash variant="inline" size={92} label="Fetching genres…" />
      </div>
    );
  }

  if (state.loading) {
    if (slow) {
      return (
        <div className="section-splash">
          <Splash variant="inline" size={92} label="Browsing the shelf…" />
        </div>
      );
    }
    return (
      <div className="poster-grid" aria-hidden>
        {Array.from({ length: 12 }, (_, index) => (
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
        <span>This genre could not be read. {state.error}</span>
        <button type="button" className="btn-ghost" onClick={state.retry}>
          Try again
        </button>
      </div>
    );
  }

  if ((state.items?.length ?? 0) === 0) {
    return (
      <div className="empty">
        <h2 className="empty-title">Nothing on this page</h2>
        <p className="empty-copy">
          The catalogue ran out past the last page — step back and keep browsing.
        </p>
        {page > 1 ? (
          <button type="button" className="btn-ghost" onClick={() => onGoTo(1)}>
            Back to the first page
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <div className="poster-grid">
        {state.items?.map((item) => (
          <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} />
        ))}
      </div>
      {state.totalPages > 1 ? (
        <div className="genre-pager">
          <button
            type="button"
            className="btn-ghost pager-btn"
            disabled={page <= 1}
            onClick={() => onGoTo(page - 1)}
          >
            <ChevronLeft size={14} aria-hidden /> Previous
          </button>
          <span className="pager-status">
            Page {page} of {state.totalPages.toLocaleString("en-GB")}
          </span>
          <button
            type="button"
            className="btn-ghost pager-btn"
            disabled={page >= state.totalPages}
            onClick={() => onGoTo(page + 1)}
          >
            Next <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      ) : null}
    </>
  );
}
