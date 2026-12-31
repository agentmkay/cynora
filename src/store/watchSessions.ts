// Watch-time journal: the local store behind the stats page.
//
// One record per player visit. The player hook (ui/player/useWatchJournal)
// accumulates content seconds the video actually advanced while playing, and
// this module owns persistence. Everything the stats page shows derives from
// this journal plus the progress store's watched marks: no engine calls for
// stats, and nothing invented. A number the stores cannot know is omitted.
//
// Storage: localStorage "cynora.sessions.v1" (renderer-local, per app
// userData). Records enter storage only once they hold real watch time, and
// the oldest ones are dropped past a cap so months of history stay bounded.

const STORAGE_KEY = "cynora.sessions.v1";
/** Bound the journal: 4000 sessions is years of daily watching. */
const MAX_SESSIONS = 4000;
/** Genres copied from the details response; metadata never carries more. */
const MAX_GENRES = 8;

export type WatchedKind = "movie" | "show";

export interface WatchSessionRecord {
  id: string;
  profileId: string;
  type: WatchedKind;
  tmdbId: number;
  /** Show-only fields, keyed per episode like the progress store. */
  season?: number;
  episode?: number;
  /** Title copied from the details response when it arrived; may be empty. */
  title: string;
  /** Genre names copied from the details response when present. */
  genres: string[];
  /** Epoch ms of the first counted second of watching. */
  startedAt: number;
  /** Epoch ms of the last update (the session's end as far as we know). */
  updatedAt: number;
  /** Content seconds the video advanced while playing (seeks excluded). */
  watchedSec: number;
  /** The session reached the completed fraction of the runtime. */
  completed: boolean;
  /** True only while the player route is still holding this session open. */
  open: boolean;
}

interface StoreShape {
  version: 1;
  sessions: WatchSessionRecord[];
}

/** The visit the player route currently has open (at most one per window). */
let openSession: WatchSessionRecord | null = null;
/** Wall clock of the last counted add, for the credit guard (transient). */
let lastWallAdd = 0;
/** Unspent wall-clock credit: watch time can never outrun real time. */
let wallCredit = 0;

/** Credit guard bounds: a gap accrues at most this much wall credit, and
 * unused credit is forgotten past this ceiling. */
const CREDIT_GAP_SEC = 2;
const CREDIT_CEILING_SEC = 90;

function readStore(): StoreShape {
  if (typeof localStorage === "undefined") return { version: 1, sessions: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { version: 1, sessions: [] };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return { version: 1, sessions: [] };
    const sessions = parseSessions((parsed as { sessions?: unknown }).sessions);
    return { version: 1, sessions };
  } catch {
    return { version: 1, sessions: [] };
  }
}

/** Lenient parse: bad records are dropped, never fatal. */
function parseSessions(value: unknown): WatchSessionRecord[] {
  if (!Array.isArray(value)) return [];
  const sessions: WatchSessionRecord[] = [];
  for (const raw of value) {
    if (typeof raw !== "object" || raw === null) continue;
    const v = raw as Record<string, unknown>;
    if (
      typeof v.id !== "string" ||
      typeof v.profileId !== "string" ||
      (v.type !== "movie" && v.type !== "show") ||
      typeof v.tmdbId !== "number" ||
      !Number.isFinite(v.tmdbId)
    ) {
      continue;
    }
    const genres = Array.isArray(v.genres)
      ? v.genres.filter((name): name is string => typeof name === "string").slice(0, MAX_GENRES)
      : [];
    sessions.push({
      id: v.id,
      profileId: v.profileId,
      type: v.type,
      tmdbId: v.tmdbId,
      ...(v.type === "show" && typeof v.season === "number" ? { season: v.season } : {}),
      ...(v.type === "show" && typeof v.episode === "number" ? { episode: v.episode } : {}),
      title: typeof v.title === "string" ? v.title : "",
      genres,
      startedAt: typeof v.startedAt === "number" ? v.startedAt : 0,
      updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : 0,
      watchedSec: typeof v.watchedSec === "number" && Number.isFinite(v.watchedSec) ? Math.max(0, v.watchedSec) : 0,
      completed: v.completed === true,
      open: v.open === true,
    });
  }
  return sessions;
}

function writeStore(store: StoreShape): void {
  if (typeof localStorage === "undefined") return;
  try {
    const trimmed = [...store.sessions]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, MAX_SESSIONS);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, sessions: trimmed }));
  } catch {
    // Quota / private mode: the journal is best-effort, never fatal.
  }
}

function upsertSession(record: WatchSessionRecord): void {
  const store = readStore();
  const rest = store.sessions.filter((session) => session.id !== record.id);
  store.sessions = [record, ...rest];
  writeStore(store);
}

function newSessionId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ?? `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface StartSessionInput {
  profileId: string;
  type: WatchedKind;
  tmdbId: number;
  season?: number;
  episode?: number;
}

/**
 * Open the session for a player visit. Any session still marked open (a
 * leftover from a crash, or the previous target) is closed first: only one
 * player route can be live in a window.
 */
export function journalStart(input: StartSessionInput): void {
  closeOpenSession(null);
  // Crash leftovers: nothing else can be holding a session in this window.
  const store = readStore();
  let changed = false;
  for (const session of store.sessions) {
    if (session.open) {
      session.open = false;
      changed = true;
    }
  }
  if (changed) writeStore(store);

  openSession = {
    id: newSessionId(),
    profileId: input.profileId,
    type: input.type,
    tmdbId: input.tmdbId,
    ...(input.type === "show" && input.season !== undefined ? { season: input.season } : {}),
    ...(input.type === "show" && input.episode !== undefined ? { episode: input.episode } : {}),
    title: "",
    genres: [],
    startedAt: Date.now(),
    updatedAt: Date.now(),
    watchedSec: 0,
    completed: false,
    open: true,
  };
  lastWallAdd = Date.now();
  wallCredit = 0;
}

/**
 * Add content seconds the video advanced while playing. Two guards keep the
 * count honest no matter what the event stream does: the caller caps each
 * tick so a seek never inflates it, and the store spends wall-clock credit,
 * so recorded time can never outrun real time (scaled by the playback rate
 * for speed controls). Credit accrues only between real adds, capped per
 * gap, so pauses and stalls hand the next tick no windfall.
 */
export function journalWatched(deltaSec: number, playbackRate = 1): void {
  if (!openSession) return;
  const delta = Number.isFinite(deltaSec) ? Math.max(0, deltaSec) : 0;
  const now = Date.now();
  const rate = Number.isFinite(playbackRate) && playbackRate > 0 ? Math.max(1, playbackRate) : 1;
  const gapSec = Math.min((now - lastWallAdd) / 1000, CREDIT_GAP_SEC);
  lastWallAdd = now;
  wallCredit = Math.min(wallCredit + gapSec * rate, CREDIT_CEILING_SEC);
  const counted = Math.min(delta, wallCredit);
  if (counted <= 0) return;
  wallCredit -= counted;
  openSession.watchedSec = roundSec(openSession.watchedSec + counted);
  openSession.updatedAt = now;
}

/** Merge details the route already fetched into the open session. */
export function journalMeta(meta: { title?: string; genres?: string[] } | null): void {
  if (!openSession || !meta) return;
  if (meta.title) openSession.title = meta.title;
  if (meta.genres && meta.genres.length > 0) {
    openSession.genres = meta.genres.slice(0, MAX_GENRES);
  }
}

/** Write the open session's current state (30s cadence and pagehide). */
export function journalPersist(): void {
  if (!openSession || openSession.watchedSec < 1) return;
  upsertSession({ ...openSession });
}

export interface CloseSessionInput {
  completed: boolean;
  title?: string;
  genres?: string[];
}

/** Finalize the open session: fold in late-arriving details, then store it. */
export function journalClose(input: CloseSessionInput): void {
  if (!openSession) return;
  if (input.title) openSession.title = input.title;
  if (input.genres && input.genres.length > 0) {
    openSession.genres = input.genres.slice(0, MAX_GENRES);
  }
  openSession.completed = input.completed;
  openSession.updatedAt = Date.now();
  closeOpenSession(openSession);
}

/**
 * Close and store `closing` (or the module's open session). Sessions without
 * real watch time are dropped: a visit that never played leaves no trace.
 */
function closeOpenSession(closing: WatchSessionRecord | null): void {
  const session = closing ?? openSession;
  openSession = null;
  if (!session) return;
  if (session.watchedSec >= 1 || session.completed) {
    session.open = false;
    session.watchedSec = roundSec(session.watchedSec);
    upsertSession({ ...session });
    notify();
  }
}

function roundSec(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * All stored sessions of one profile, newest first. Sessions still marked
 * open (a crash left them behind) read as closed: the seconds they hold are
 * real watching. The stored bytes are left alone; only the player writes.
 */
export function listWatchSessions(profileId: string): WatchSessionRecord[] {
  return readStore()
    .sessions.filter((session) => session.profileId === profileId)
    .map((session) => (session.open ? { ...session, open: false } : session))
    .sort((a, b) => b.startedAt - a.startedAt);
}

/** How many journal sessions one profile holds (Settings history count). */
export function countProfileSessions(profileId: string): number {
  return readStore().sessions.filter((session) => session.profileId === profileId).length;
}

/** Drop every journal session of one profile (watch-history clear, delete). */
export function clearProfileSessions(profileId: string): void {
  const store = readStore();
  const kept = store.sessions.filter((session) => session.profileId !== profileId);
  if (kept.length === store.sessions.length) return;
  writeStore({ version: 1, sessions: kept });
  notify();
}

// --- change notifications (the stats page re-aggregates through these) ------

const listeners = new Set<() => void>();

/** Fires on every persisted change. Returns an unsubscribe function. */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  for (const listener of listeners) listener();
}
