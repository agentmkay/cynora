// Endpoint functions for the Elementum JSON API, grouped as in the OpenAPI tags.
// Timeouts are per endpoint: several routes are documented as slow (see comments).

import { request } from "./client";
import type {
  Genre,
  LibraryFilters,
  LibraryFilterOption,
  MediaItemPage,
  MediaKind,
  MovieDetails,
  MovieListName,
  PlaybackProgress,
  PlaybackRequest,
  PlaybackSession,
  Person,
  PersonCredits,
  Season,
  ShowDetails,
  ShowListName,
  Stream,
  SystemInfo,
  WatchedKind,
  WatchedRequest,
} from "./types";

// --- system -----------------------------------------------------------------

export function getSystemInfo(signal?: AbortSignal): Promise<SystemInfo> {
  return request<SystemInfo>("/system/info", { signal, timeoutMs: 5_000 });
}

// --- catalogs ----------------------------------------------------------------

export interface ListParams {
  genre?: number;
  year?: number;
  page?: number;
  limit?: number;
  lang?: string;
  signal?: AbortSignal;
}

/** The engine's movie `by_genre` handler can emit the same title twice on one
 * page (verified live 0.1.123: a library title repeated inside the TMDB
 * window). Grids key cards by type+id, so drop repeats at the boundary. */
function dedupePage(page: MediaItemPage): MediaItemPage {
  const seen = new Set<string>();
  const items = page.items.filter((item) => {
    const key = `${item.type}-${item.tmdb_id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return items.length === page.items.length ? page : { ...page, items };
}

export function listMovies(list: MovieListName, params: ListParams = {}): Promise<MediaItemPage> {
  const { signal, ...rest } = params;
  return request<MediaItemPage>(`/movies/lists/${list}`, { params: rest, signal, timeoutMs: 30_000 }).then(dedupePage);
}

export function listShows(list: ShowListName, params: ListParams = {}): Promise<MediaItemPage> {
  const { signal, ...rest } = params;
  return request<MediaItemPage>(`/shows/lists/${list}`, { params: rest, signal, timeoutMs: 30_000 }).then(dedupePage);
}

export function listMovieGenres(signal?: AbortSignal): Promise<Genre[]> {
  return request<Genre[]>("/movies/genres", { signal });
}

export function listShowGenres(signal?: AbortSignal): Promise<Genre[]> {
  return request<Genre[]>("/shows/genres", { signal });
}

// --- search -------------------------------------------------------------------
// Spec quirk: one media type per call. Combine searchMovies + searchShows for
// a mixed dropdown (see useSearch in the renderer).

export async function searchMovies(
  query: string,
  params: { limit?: number; signal?: AbortSignal } = {},
): Promise<MediaItemPage> {
  return request<MediaItemPage>("/search", {
    params: { query, type: "movie", limit: params.limit },
    signal: params.signal,
    timeoutMs: 15_000,
  });
}

export async function searchShows(
  query: string,
  params: { limit?: number; signal?: AbortSignal } = {},
): Promise<MediaItemPage> {
  return request<MediaItemPage>("/search", {
    params: { query, type: "show", limit: params.limit },
    signal: params.signal,
    timeoutMs: 15_000,
  });
}

// --- details ------------------------------------------------------------------

export function getMovie(
  tmdbId: number,
  params: { lang?: string; signal?: AbortSignal } = {},
): Promise<MovieDetails> {
  return request<MovieDetails>(`/movies/${tmdbId}`, {
    params: { lang: params.lang },
    signal: params.signal,
    timeoutMs: 30_000,
  });
}

export function getShow(
  tmdbId: number,
  params: { lang?: string; signal?: AbortSignal } = {},
): Promise<ShowDetails> {
  return request<ShowDetails>(`/shows/${tmdbId}`, {
    params: { lang: params.lang },
    signal: params.signal,
    timeoutMs: 30_000,
  });
}

export function getSeason(
  tmdbId: number,
  season: number,
  params: { signal?: AbortSignal } = {},
): Promise<Season> {
  return request<Season>(`/shows/${tmdbId}/seasons/${season}`, {
    signal: params.signal,
    timeoutMs: 30_000,
  });
}

export function getPerson(
  tmdbId: number,
  params: { signal?: AbortSignal } = {},
): Promise<Person> {
  return request<Person>(`/people/${tmdbId}`, { signal: params.signal, timeoutMs: 30_000 });
}

export function getPersonCredits(
  tmdbId: number,
  params: { signal?: AbortSignal } = {},
): Promise<PersonCredits> {
  return request<PersonCredits>(`/people/${tmdbId}/credits`, {
    signal: params.signal,
    timeoutMs: 30_000,
  });
}

// --- streams -------------------------------------------------------------------
// Spec: blocking call, bounded by Elementum's provider timeout (about a minute).
// 502 = providers unreachable; empty array = no results.

export function listMovieStreams(
  tmdbId: number,
  params: { signal?: AbortSignal } = {},
): Promise<Stream[]> {
  return request<Stream[]>(`/movies/${tmdbId}/streams`, {
    signal: params.signal,
    timeoutMs: 120_000,
  });
}

export function listEpisodeStreams(
  showTmdbId: number,
  season: number,
  episode: number,
  params: { signal?: AbortSignal } = {},
): Promise<Stream[]> {
  return request<Stream[]>(`/shows/${showTmdbId}/seasons/${season}/episodes/${episode}/streams`, {
    signal: params.signal,
    timeoutMs: 120_000,
  });
}

// --- playback -------------------------------------------------------------------
// Session rules from the spec: only one API session at a time (a new one stops
// the old); the session dies after 60s without a GET or progress call; the
// signed stream_url must be used as-is (it carries expiry + signature).

export function createPlayback(body: PlaybackRequest): Promise<PlaybackSession | undefined> {
  // 204 (no torrent to offer) resolves to undefined.
  return request<PlaybackSession | undefined>("/playback", {
    method: "POST",
    body,
    timeoutMs: 130_000,
  });
}

export function getPlayback(id: string): Promise<PlaybackSession> {
  return request<PlaybackSession>(`/playback/${id}`, { timeoutMs: 10_000 });
}

export function deletePlayback(id: string): Promise<void> {
  return request<void>(`/playback/${id}`, { method: "DELETE" });
}

export function reportPlaybackProgress(id: string, body: PlaybackProgress): Promise<void> {
  return request<void>(`/playback/${id}/progress`, { method: "POST", body, timeoutMs: 10_000 });
}

// --- watched ---------------------------------------------------------------------

export function markWatched(kind: WatchedKind, body: WatchedRequest): Promise<void> {
  return request<void>(`/watched/${kind}`, { method: "POST", body, timeoutMs: 20_000 });
}

export function markUnwatched(kind: WatchedKind, body: WatchedRequest): Promise<void> {
  return request<void>(`/watched/${kind}`, { method: "DELETE", body, timeoutMs: 20_000 });
}

// --- library -----------------------------------------------------------------------
// Spec: the first /library/{media}/filters call for a language can take about a
// minute for a large library (reads all details from TMDB).

export interface LibraryListParams {
  page?: number;
  limit?: number;
  state?: "watched" | "unwatched" | "started";
  sort?: "added" | "watched" | "title" | "year" | "rating";
  order?: "asc" | "desc";
  /** A genre name from /library/{media}/filters, same lang. */
  genre?: string;
  signal?: AbortSignal;
}

export function listLibraryMovies(params: LibraryListParams = {}): Promise<MediaItemPage> {
  const { signal, ...rest } = params;
  return request<MediaItemPage>("/library/movies", { params: rest, signal, timeoutMs: 45_000 });
}

export function listLibraryShows(params: LibraryListParams = {}): Promise<MediaItemPage> {
  const { signal, ...rest } = params;
  return request<MediaItemPage>("/library/shows", { params: rest, signal, timeoutMs: 45_000 });
}

export function listLibraryFilters(media: MediaKind, signal?: AbortSignal): Promise<LibraryFilters> {
  return request<LibraryFilters>(`/library/${media}/filters`, { signal, timeoutMs: 90_000 });
}

export function addToLibrary(media: MediaKind, tmdbId: number): Promise<void> {
  return request<void>(`/library/${media}/${tmdbId}`, { method: "POST", timeoutMs: 20_000 });
}

export function removeFromLibrary(media: MediaKind, tmdbId: number): Promise<void> {
  return request<void>(`/library/${media}/${tmdbId}`, { method: "DELETE", timeoutMs: 20_000 });
}

export type { LibraryFilterOption };
