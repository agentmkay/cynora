// Wave-2 seam contract for local playback progress.
//
// The store itself (persistence + React wiring) is owned by the
// continue-watching seam; title pages import these TYPES read-only and must
// handle an empty store (no resume points at all) gracefully. When the real
// store lands, only consumers should need to change where they read the
// snapshot from - the shapes below are the contract.

import type { MediaType } from "../api/types";

export interface MediaProgress {
  type: MediaType;
  tmdb_id: number;
  season?: number;
  episode?: number;
  /** 0..1 completion fraction. */
  progress: number;
  /** Position to resume from, in seconds. */
  resume_s: number | null;
  updated_at: string;
}

/** Keyed by progressKey; a snapshot with no entries means "nothing to resume". */
export type ProgressSnapshot = Record<string, MediaProgress>;

export function progressKey(type: MediaType, tmdbId: number, season?: number, episode?: number): string {
  const parts = [type, String(tmdbId)];
  if (season !== undefined) parts.push(String(season));
  if (episode !== undefined) parts.push(String(episode));
  return parts.join(":");
}

export function readMediaProgress(
  snapshot: ProgressSnapshot,
  type: MediaType,
  tmdbId: number,
  season?: number,
  episode?: number,
): MediaProgress | null {
  return snapshot[progressKey(type, tmdbId, season, episode)] ?? null;
}
