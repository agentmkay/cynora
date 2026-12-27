// App-side resume points ("Continue Watching" data).
//
// The engine's own watched/resume endpoints 409 without a linked tracker
// (`tracker_not_authorized`), so Cynora keeps playback position itself. The
// player writes here while a session is open; the profiles agent reads this
// module for the Continue Watching row. Contract: docs/wave2-progress-store.md.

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
  };
  const store = readStore();
  store[progressKey(point)] = point;
  writeStore(store);
  return point;
}

export function getResumePoint(ref: ProgressRef): ResumePoint | null {
  return readStore()[progressKey(ref)] ?? null;
}

export function clearResumePoint(ref: ProgressRef): void {
  const store = readStore();
  const key = progressKey(ref);
  if (key in store) {
    delete store[key];
    writeStore(store);
  }
}

export interface ListResumeOptions {
  /** Drop entries at/below RESUME_MIN_SEC or past RESUME_COMPLETE_FRACTION. */
  resumableOnly?: boolean;
}

/** All resume points, most recently watched first. Continue Watching consumes this. */
export function listResumePoints(options: ListResumeOptions = {}): ResumePoint[] {
  const points = Object.values(readStore()).sort((a, b) => b.updatedAt - a.updatedAt);
  return options.resumableOnly ? points.filter(isResumable) : points;
}

/** Newest resume point across a show's episodes, or null. Used by "Resume S1:E3". */
export function latestShowResumePoint(showTmdbId: number): ResumePoint | null {
  const prefix = `show:${showTmdbId}:`;
  const points = Object.values(readStore())
    .filter((point) => progressKey(point).startsWith(prefix))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  return points[0] ?? null;
}
