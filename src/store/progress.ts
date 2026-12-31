// App-side resume points ("Continue Watching" data).
//
// The engine's own watched/resume endpoints 409 without a linked tracker
// (`tracker_not_authorized`), so Cynora keeps playback position itself. The
// player writes here while a session is open; continue-watching reads this
// module through the progressContract registration below.
// Contract: docs/wave2-progress-store.md + src/store/progressContract.ts.

import {
  registerProgressStore,
  type ProgressStoreApi,
  type ResumePoint as ContractResumePoint,
} from "./progressContract";

export type ProgressType = "movie" | "show";

export interface ProgressRef {
  type: ProgressType;
  tmdbId: number;
  /** Show-only fields. Keys stay per-episode so a show remembers its episode. */
  season?: number;
  episode?: number;
}

export interface ResumePoint extends ProgressRef {
  /** Playback position in seconds. */
  positionSec: number;
  /** Full duration in seconds (0 when unknown). */
  durationSec: number;
  /** Epoch milliseconds of the last write. */
  updatedAt: number;
  /** Human label of the stream that was played, e.g. "1080p Blu-Ray H.264". */
  streamLabel: string;
  /** Title shown in Continue Watching (movie title, or show title for episodes). */
  title: string;
  /** Episode display name for shows ("S1:E3 Pilot"), empty for movies. */
  subtitle: string;
  /** Poster URL copied from the details response for list rendering. */
  poster: string | null;
  /** Owning profile. Entries without one are legacy and hidden from profile reads. */
  profileId?: string;
}

const STORAGE_KEY = "cynora.progress.v1";

/** A position worth resuming: past the cold-open and not effectively finished. */
export const RESUME_MIN_SEC = 30;
/** Past this fraction the item counts as finished and stops resuming. */
export const RESUME_COMPLETE_FRACTION = 0.95;

export function progressKey(ref: ProgressRef): string {
  if (ref.type === "show" && ref.season !== undefined && ref.episode !== undefined) {
    return `show:${ref.tmdbId}:${ref.season}:${ref.episode}`;
  }
  return `${ref.type}:${ref.tmdbId}`;
}

export function isResumable(point: ResumePoint): boolean {
  if (point.positionSec <= RESUME_MIN_SEC) return false;
  if (point.durationSec > 0 && point.positionSec >= point.durationSec * RESUME_COMPLETE_FRACTION) {
    return false;
  }
  return true;
}

interface StoreShape {
  [key: string]: ResumePoint;
}

function readStore(): StoreShape {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    return parsed as StoreShape;
  } catch {
    return {};
  }
}

function writeStore(store: StoreShape): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Private mode / quota: resume points are best-effort, never fatal.
  }
}

export interface SaveResumeInput extends ProgressRef {
  positionSec: number;
  durationSec: number;
  streamLabel: string;
  title: string;
  subtitle?: string;
  poster?: string | null;
  profileId?: string;
}

/** Upsert one resume point. Returns the stored entry (with updatedAt set). */
export function saveResumePoint(input: SaveResumeInput): ResumePoint {
  const position = Number.isFinite(input.positionSec) ? Math.max(0, input.positionSec) : 0;
  const duration = Number.isFinite(input.durationSec) ? Math.max(0, input.durationSec) : 0;
  const point: ResumePoint = {
    type: input.type,
    tmdbId: input.tmdbId,
    ...(input.type === "show" && input.season !== undefined ? { season: input.season } : {}),
    ...(input.type === "show" && input.episode !== undefined ? { episode: input.episode } : {}),
    positionSec: position,
    durationSec: duration,
    updatedAt: Date.now(),
    streamLabel: input.streamLabel,
    title: input.title,
    subtitle: input.subtitle ?? "",
    poster: input.poster ?? null,
    ...(input.profileId !== undefined ? { profileId: input.profileId } : {}),
  };
  const store = readStore();
  store[progressKey(point)] = point;
  writeStore(store);
  notify();
  return point;
}

/** Profile filter: when set, only entries stamped with that profile id match. */
function matchesProfile(point: ResumePoint, profileId: string | undefined): boolean {
  return profileId === undefined ? point.profileId === undefined : point.profileId === profileId;
}

export function getResumePoint(ref: ProgressRef, profileId?: string): ResumePoint | null {
  const point = readStore()[progressKey(ref)] ?? null;
  return point !== null && matchesProfile(point, profileId) ? point : null;
}

export function clearResumePoint(ref: ProgressRef, profileId?: string): void {
  const store = readStore();
  const key = progressKey(ref);
  const point = store[key];
  if (point && matchesProfile(point, profileId)) {
    delete store[key];
    writeStore(store);
    notify();
  }
}

/** Drop every resume point of one profile (watch-history clear). */
export function clearProfileProgress(profileId: string): void {
  const store = readStore();
  let changed = false;
  for (const [key, point] of Object.entries(store)) {
    if (point.profileId === profileId) {
      delete store[key];
      changed = true;
    }
  }
  if (changed) {
    writeStore(store);
    notify();
  }
}

export interface ListResumeOptions {
  /** Drop entries at/below RESUME_MIN_SEC or past RESUME_COMPLETE_FRACTION. */
  resumableOnly?: boolean;
  /** Only entries saved by this profile (undefined keeps legacy entries only). */
  profileId?: string;
}

/** All resume points, most recently watched first. Continue Watching consumes this. */
export function listResumePoints(options: ListResumeOptions = {}): ResumePoint[] {
  const points = Object.values(readStore())
    .filter((point) => matchesProfile(point, options.profileId))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return options.resumableOnly ? points.filter(isResumable) : points;
}

/** Newest resume point across a show's episodes, or null. Used by "Resume S1:E3". */
export function latestShowResumePoint(showTmdbId: number, profileId?: string): ResumePoint | null {
  const prefix = `show:${showTmdbId}:`;
  const points = Object.values(readStore())
    .filter((point) => progressKey(point).startsWith(prefix) && matchesProfile(point, profileId))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return points[0] ?? null;
}

// --- watched marks -----------------------------------------------------------
//
// Completed playback, kept per profile. The engine's watched endpoints 409
// without a linked tracker, so Cynora derives watched state itself: the player
// calls markWatched when a session reaches the end (or passes ~95%), and
// badges read isWatched. A stored resume point past RESUME_COMPLETE_FRACTION
// also reads as watched, so data saved before marks existed keeps meaning the
// same thing. Keys are `${progressKey}#${profileId}` so profiles never see
// each other's marks.

const WATCHED_STORAGE_KEY = "cynora.watched.v1";

interface WatchedMark extends ProgressRef {
  /** Epoch ms the mark was written. */
  watchedAt: number;
  /** Owning profile. Entries without one are legacy. */
  profileId?: string;
}

interface WatchedStoreShape {
  [key: string]: WatchedMark;
}

function readWatchedStore(): WatchedStoreShape {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(WATCHED_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    return parsed as WatchedStoreShape;
  } catch {
    return {};
  }
}

function writeWatchedStore(store: WatchedStoreShape): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(WATCHED_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Private mode / quota: watched marks are best-effort, never fatal.
  }
}

function watchedKey(ref: ProgressRef, profileId: string | undefined): string {
  const base = progressKey(ref);
  return profileId === undefined ? base : `${base}#${profileId}`;
}

function watchedMatchesProfile(mark: WatchedMark, profileId: string | undefined): boolean {
  return profileId === undefined ? mark.profileId === undefined : mark.profileId === profileId;
}

/** True when this stored position has run past the completed fraction. */
export function isCompletedResume(point: ResumePoint): boolean {
  return point.durationSec > 0 && point.positionSec >= point.durationSec * RESUME_COMPLETE_FRACTION;
}

/** Mark a title (or one episode) watched for a profile. Player write path. */
export function markWatched(ref: ProgressRef, profileId?: string): void {
  const key = watchedKey(ref, profileId);
  const store = readWatchedStore();
  if (store[key]) return;
  store[key] = {
    type: ref.type,
    tmdbId: ref.tmdbId,
    ...(ref.type === "show" && ref.season !== undefined ? { season: ref.season } : {}),
    ...(ref.type === "show" && ref.episode !== undefined ? { episode: ref.episode } : {}),
    watchedAt: Date.now(),
    ...(profileId !== undefined ? { profileId } : {}),
  };
  writeWatchedStore(store);
  notify();
}

/**
 * Watched state of one title/episode for a profile: an explicit mark from a
 * finished session, or a stored resume point that ran past ~95%. Only what
 * playback actually observed counts; unknown stays unknown (unwatched).
 */
export function isWatched(ref: ProgressRef, profileId?: string): boolean {
  const mark = readWatchedStore()[watchedKey(ref, profileId)];
  if (mark && watchedMatchesProfile(mark, profileId)) return true;
  const point = getResumePoint(ref, profileId);
  return point !== null && isCompletedResume(point);
}

/** How many watched marks one profile holds (Settings history count). */
export function countWatchedMarks(profileId: string): number {
  return Object.values(readWatchedStore()).filter((mark) => mark.profileId === profileId).length;
}

/** Drop every watched mark of one profile (watch-history clear, profile delete). */
export function clearProfileWatched(profileId: string): void {
  const store = readWatchedStore();
  let changed = false;
  for (const [key, mark] of Object.entries(store)) {
    if (mark.profileId === profileId) {
      delete store[key];
      changed = true;
    }
  }
  if (changed) {
    writeWatchedStore(store);
    notify();
  }
}

// --- read access for the stats page -----------------------------------------
//
// The stats page needs completion times, not just the isWatched boolean, so
// the marks of one profile are exposed here without leaking the raw store.

export interface WatchedMarkInfo {
  type: ProgressType;
  tmdbId: number;
  season?: number;
  episode?: number;
  /** Epoch ms the mark was written. */
  watchedAt: number;
}

/** Watched marks of one profile, most recent first. */
export function listWatchedMarks(profileId: string): WatchedMarkInfo[] {
  return Object.values(readWatchedStore())
    .filter((mark) => mark.profileId === profileId)
    .map((mark) => ({
      type: mark.type,
      tmdbId: mark.tmdbId,
      ...(mark.type === "show" && mark.season !== undefined ? { season: mark.season } : {}),
      ...(mark.type === "show" && mark.episode !== undefined ? { episode: mark.episode } : {}),
      watchedAt: mark.watchedAt,
    }))
    .sort((a, b) => b.watchedAt - a.watchedAt);
}

// --- change notifications (Continue Watching re-renders through these) ------

const listeners = new Set<() => void>();

/** Fires on every store mutation. Returns an unsubscribe function. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(): void {
  for (const listener of listeners) listener();
}

// --- progressContract registration (continue-watching reads through this) ---

function toContractPoint(point: ResumePoint): ContractResumePoint {
  return {
    id: progressKey(point),
    kind: point.type,
    tmdbId: point.tmdbId,
    title: point.title,
    poster: point.poster,
    progress: point.durationSec > 0 ? point.positionSec / point.durationSec : 0,
    positionSeconds: point.positionSec,
    durationSeconds: point.durationSec > 0 ? point.durationSec : null,
    updatedAt: point.updatedAt,
    episode:
      point.type === "show" && point.season !== undefined && point.episode !== undefined
        ? { season: point.season, number: point.episode, title: point.subtitle || null }
        : null,
  };
}

function contractIdToRef(id: string): ProgressRef | null {
  const match = /^(movie|show):(\d+)(?::(\d+):(\d+))?$/.exec(id);
  if (!match) return null;
  // The regex guarantees groups 1-2; 3-4 exist only for shows.
  const kind = match[1] as ProgressType;
  const tmdbId = Number(match[2]);
  if (kind === "show" && match[3] !== undefined && match[4] !== undefined) {
    return { type: "show", tmdbId, season: Number(match[3]), episode: Number(match[4]) };
  }
  return { type: kind, tmdbId };
}

const contractApi: ProgressStoreApi = {
  getResumePoints(profileId: string): ContractResumePoint[] {
    return listResumePoints({ profileId, resumableOnly: true }).map(toContractPoint);
  },
  dismissResumePoint(profileId: string, id: string): void {
    const ref = contractIdToRef(id);
    if (ref) clearResumePoint(ref, profileId);
  },
  subscribe,
};

registerProgressStore(contractApi);
