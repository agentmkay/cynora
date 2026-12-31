// Pure types + validation for the local profile store. No React or Electron
// imports here: the main process (persistence + IPC) and the renderer store
// both import this file. Persistence: userData/profiles.json in Electron,
// localStorage in a plain-browser preview.

import type { MediaType } from "../api/types";
import type { ResumePoint } from "./progressContract";

export const AVATAR_IDS = ["popcorn", "fox", "robot", "ghost", "cat", "clapper", "comet", "smile"] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export const DEFAULT_AVATAR: AvatarId = "popcorn";

export interface WatchlistEntry {
  type: MediaType;
  tmdbId: number;
  title: string;
  year: number | null;
  /** Absolute TMDB poster URL at save time, or null. */
  poster: string | null;
  addedAt: number;
}

export interface ProfileRecord {
  id: string;
  name: string;
  avatarId: AvatarId;
  createdAt: number;
  watchlist: WatchlistEntry[];
  resumePoints: ResumePoint[];
  /** Settings > Playback: auto-play next episode. Missing on older records reads as on. */
  autoPlayNext: boolean;
}

export interface ProfilesSnapshot {
  version: 1;
  activeProfileId: string | null;
  profiles: ProfileRecord[];
}

export const MAX_NAME_LENGTH = 40;
const MAX_WATCHLIST = 200;
const MAX_RESUME_POINTS = 60;

export function emptySnapshot(): ProfilesSnapshot {
  return { version: 1, activeProfileId: null, profiles: [] };
}

export function newProfileId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function isAvatarId(value: unknown): value is AvatarId {
  return typeof value === "string" && (AVATAR_IDS as readonly string[]).includes(value);
}

export function normalizeName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

function isMediaType(value: unknown): value is MediaType {
  return value === "movie" || value === "show";
}

function isEpisode(value: unknown): ResumePoint["episode"] {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.season !== "number" || typeof v.number !== "number") return null;
  return {
    season: v.season,
    number: v.number,
    title: typeof v.title === "string" ? v.title : null,
  };
}

function parseWatchlist(value: unknown): WatchlistEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: WatchlistEntry[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const v = raw as Record<string, unknown>;
    if (!isMediaType(v.type) || typeof v.tmdbId !== "number" || !Number.isFinite(v.tmdbId)) continue;
    entries.push({
      type: v.type,
      tmdbId: v.tmdbId,
      title: typeof v.title === "string" ? v.title : "Unknown title",
      year: typeof v.year === "number" ? v.year : null,
      poster: typeof v.poster === "string" ? v.poster : null,
      addedAt: typeof v.addedAt === "number" ? v.addedAt : 0,
    });
    if (entries.length >= MAX_WATCHLIST) break;
  }
  return entries;
}

function parseResumePoints(value: unknown): ResumePoint[] {
  if (!Array.isArray(value)) return [];
  const points: ResumePoint[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const v = raw as Record<string, unknown>;
    if (typeof v.id !== "string" || !isMediaType(v.kind) || typeof v.tmdbId !== "number") continue;
    points.push({
      id: v.id,
      kind: v.kind,
      tmdbId: v.tmdbId,
      title: typeof v.title === "string" ? v.title : "Unknown title",
      poster: typeof v.poster === "string" ? v.poster : null,
      progress: typeof v.progress === "number" ? Math.min(1, Math.max(0, v.progress)) : 0,
      positionSeconds: typeof v.positionSeconds === "number" ? v.positionSeconds : 0,
      durationSeconds: typeof v.durationSeconds === "number" ? v.durationSeconds : null,
      updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : 0,
      episode: isEpisode(v.episode),
    });
    if (points.length >= MAX_RESUME_POINTS) break;
  }
  return points;
}

function parseProfile(raw: unknown): ProfileRecord | null {
  if (typeof raw !== "object" || raw === null) return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== "string" || v.id.length === 0) return null;
  return {
    id: v.id,
    name: normalizeName(v.name) || "Profile",
    avatarId: isAvatarId(v.avatarId) ? v.avatarId : DEFAULT_AVATAR,
    createdAt: typeof v.createdAt === "number" ? v.createdAt : Date.now(),
    watchlist: parseWatchlist(v.watchlist),
    resumePoints: parseResumePoints(v.resumePoints),
    // Records saved before this setting existed keep the default (on);
    // only an explicit false turns it off.
    autoPlayNext: v.autoPlayNext !== false,
  };
}

/** Lenient parse: bad entries are dropped or defaulted, never fatal. Returns
 * null only when the file is not a v1 snapshot at all (caller replaces it). */
export function parseSnapshot(value: unknown): ProfilesSnapshot | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (v.version !== 1 || !Array.isArray(v.profiles)) return null;
  const profiles: ProfileRecord[] = [];
  for (const raw of v.profiles) {
    const profile = parseProfile(raw);
    if (profile) profiles.push(profile);
  }
  const ids = new Set(profiles.map((profile) => profile.id));
  const activeProfileId =
    typeof v.activeProfileId === "string" && ids.has(v.activeProfileId) ? v.activeProfileId : null;
  return { version: 1, activeProfileId, profiles };
}
