// Read-side contract for the app-side progress store (src/store/progress.ts,
// owned by the player seam).
//
// docs/wave2-progress-store.md did not exist when the profiles/library seam
// was built, so the contract lives here. When the player seam's store lands,
// it should implement ProgressStoreApi and call registerProgressStore(api)
// once at module init - continueWatching then reads through it automatically.
// Until a store registers, the continue-watching row falls back to the
// per-profile resume points in the profiles store (write path:
// useProfiles().resumeUpsert, persisted in Electron userData per profile).

import type { MediaType } from "../api/types";

export interface ResumePoint {
  /** Stable id: `${kind}:${tmdbId}`, plus `:s${season}e${episode}` for episodes. */
  id: string;
  kind: MediaType;
  tmdbId: number;
  title: string;
  /** Absolute TMDB poster URL (w342 or larger), or null. */
  poster: string | null;
  /** 0..1 watch fraction. */
  progress: number;
  positionSeconds: number;
  durationSeconds: number | null;
  /** Epoch ms of the last progress write; the row sorts newest first. */
  updatedAt: number;
  /** Set for shows: the next episode to resume. */
  episode: { season: number; number: number; title: string | null } | null;
}

export interface ProgressStoreApi {
  getResumePoints(profileId: string): ResumePoint[];
  dismissResumePoint(profileId: string, id: string): void;
  /** Fires on any change (any profile). Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

let registered: ProgressStoreApi | null = null;

export function registerProgressStore(api: ProgressStoreApi | null): void {
  registered = api;
}

export function getRegisteredProgressStore(): ProgressStoreApi | null {
  return registered;
}
