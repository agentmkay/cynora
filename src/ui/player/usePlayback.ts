// Playback session lifecycle for the player route.
//
// Protocol (docs/wave2-seams.md + openapi snapshot): search /streams, POST the
// chosen Stream.uri to /playback (one API session at a time; a new one stops
// the old), poll GET /playback/{id} every few seconds (the poll itself is the
// pre-ready keepalive), auto-pick a file on choosing_file (POST again with
// file_index -> NEW session id), use stream_url verbatim once ready, DELETE
// the session on exit. Session dies server-side after 60s without a GET or a
// progress POST; once ready the component's progress reporting takes over.
//
// Stream choice: rankStreams() prefers audio the video element can decode
// (audioCompat.ts); pick(index) from the versions panel switches torrent with
// the cached list, no new provider search.

import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPlayback,
  deletePlayback,
  getPlayback,
  listEpisodeStreams,
  listMovieStreams,
} from "../../api/endpoints";
import type { PlaybackSession, Stream } from "../../api/types";
import type { ProgressType } from "../../store/progress";
import { audioCompat, COMPAT_RANK } from "./audioCompat";

export interface PlayerTarget {
  kind: ProgressType;
  tmdbId: number;
  /** Show-only. */
  season?: number;
  episode?: number;
}

export type PlayerStatus =
  | { phase: "starting"; note: string }
  | {
      phase: "session";
      state: "resolving" | "buffering";
      session: PlaybackSession;
      stream: Stream;
    }
  | { phase: "ready"; session: PlaybackSession; streamUrl: string; stream: Stream }
  | { phase: "error"; message: string; code: string | null };

const RESOLUTION_RANK: Record<string, number> = {
  "240p": 1,
  "480p": 2,
  "720p": 3,
  "1080p": 4,
  "2K": 5,
  "4K": 6,
};

/** Plays-sound first: streams whose audio the video element can decode rank
 * ahead of unknown ones, which rank ahead of known-bad tracks (AC-3/DTS/
 * E-AC-3/TrueHD play as a silent film). Inside a bucket the old order stands:
 * top seeds first, then resolution, then size, deterministically. */
export function rankStreams(streams: Stream[]): Stream[] {
  return [...streams].sort((a, b) => {
    const compat = COMPAT_RANK[audioCompat(a).compat] - COMPAT_RANK[audioCompat(b).compat];
    if (compat !== 0) return compat;
    if (b.seeds !== a.seeds) return b.seeds - a.seeds;
    const rank = (RESOLUTION_RANK[b.resolution ?? ""] ?? 0) - (RESOLUTION_RANK[a.resolution ?? ""] ?? 0);
    if (rank !== 0) return rank;
    return (b.size_bytes ?? 0) - (a.size_bytes ?? 0);
  });
}

export function pickStream(streams: Stream[]): Stream | null {
  return rankStreams(streams)[0] ?? null;
}

/** choosing_file: the largest file is the feature presentation in practice. */
function pickFile(session: PlaybackSession): number {
  const files = session.files ?? [];
  if (files.length === 0) return 0;
  const best = [...files].sort((a, b) => b.size_bytes - a.size_bytes)[0];
  return best ? best.index : 0;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Drives one playback session for `target`. Restarts on `retry()` (fresh
 * stream search, auto-pick again), switches torrent on `pick(index)` without
 * refetching (the sorted list is cached), and tears the session down on
 * unmount or target change. Each run gets a task id: any older task stops
 * touching status and its session is stopped by the newer one (StrictMode
 * safe; one API session at a time is still the rule).
 */
export function usePlayback(target: PlayerTarget, clientId: string): {
  status: PlayerStatus;
  retry: () => void;
  /** Sorted candidates for the versions panel (null until the first search lands). */
  streams: Stream[] | null;
  /** Start playback from the candidate at `index` (into the sorted list). */
  pick: (index: number) => void;
} {
  const [status, setStatus] = useState<PlayerStatus>({ phase: "starting", note: "Looking for streams" });
  const [streams, setStreams] = useState<Stream[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const sessionRef = useRef<string | null>(null);
  const taskRef = useRef(0);
  const streamsRef = useRef<Stream[] | null>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const targetRef = useRef(target);
  targetRef.current = target;
  const clientIdRef = useRef(clientId);
  clientIdRef.current = clientId;

  const stopSession = useCallback((id: string | null): void => {
    if (id) void deletePlayback(id).catch(() => undefined);
  }, []);

  const openSession = useCallback(
    async (stream: Stream, fileIndex?: number): Promise<PlaybackSession> => {
      // One session at a time: drop the previous one before asking for a new.
      stopSession(sessionRef.current);
      sessionRef.current = null;

      const currentTarget = targetRef.current;
      const session = await createPlayback({
        uri: stream.uri,
        client_id: clientIdRef.current,
        type: currentTarget.kind === "movie" ? "movie" : "episode",
        tmdb_id: currentTarget.tmdbId,
        ...(currentTarget.kind === "show" && currentTarget.season !== undefined
          ? { season: currentTarget.season }
          : {}),
        ...(currentTarget.kind === "show" && currentTarget.episode !== undefined
          ? { episode: currentTarget.episode }
          : {}),
        ...(fileIndex !== undefined ? { file_index: fileIndex } : {}),
      });

      if (!session) {
        // 204: engine had no torrent to offer for this uri.
        throw new Error("The engine could not start a session for this stream.");
      }
      sessionRef.current = session.id;
      return session;
    },
    [stopSession],
  );

  const runTask = useCallback(
    async (taskId: number, chosen: Stream | null): Promise<void> => {
      const dead = () => taskRef.current !== taskId;
      try {
        let stream = chosen;
        if (!stream) {
          setStatus({ phase: "starting", note: "Looking for streams" });
          const currentTarget = targetRef.current;
          const found =
            currentTarget.kind === "movie"
              ? await listMovieStreams(currentTarget.tmdbId)
              : await listEpisodeStreams(
                  currentTarget.tmdbId,
                  currentTarget.season ?? 1,
                  currentTarget.episode ?? 1,
                );
          if (dead()) return;

          const sorted = rankStreams(found);
          streamsRef.current = sorted;
          setStreams(sorted);
          stream = sorted[0] ?? null;
          if (!stream) {
            setStatus({
              phase: "error",
              code: null,
              message: "No streams were found for this title. Try another one.",
            });
            return;
          }
        }

        setStatus({ phase: "starting", note: "Opening a playback session" });
        let session = await openSession(stream);
        if (dead()) return;
        let ticks = 0;

        for (;;) {
          if (session.state === "ready" && session.stream_url) {
            setStatus({ phase: "ready", session, streamUrl: session.stream_url, stream });
            return;
          }
          if (session.state === "error") {
            setStatus({
              phase: "error",
              code: session.error?.code ?? "playback_failed",
              message: session.error?.message ?? "The engine could not play this stream.",
            });
            return;
          }
          if (session.state === "stopped") {
            setStatus({ phase: "error", code: null, message: "The engine stopped the session." });
            return;
          }

          if (session.state === "choosing_file" && (session.files?.length ?? 0) > 0) {
            setStatus({ phase: "starting", note: "Choosing the file" });
            session = await openSession(stream, pickFile(session));
            if (dead()) return;
            continue;
          }

          const state = session.state === "resolving" ? "resolving" : "buffering";
          setStatus({ phase: "session", state, session, stream });
          await wait(2_500);
          if (dead()) return;
          // Poll doubles as the pre-ready keepalive (60s server timeout).
          ticks += 1;
          if (ticks > 240) {
            setStatus({ phase: "error", code: null, message: "Buffering is taking too long." });
            return;
          }
          session = await getPlayback(session.id);
          if (dead()) return;
        }
      } catch (error) {
        if (dead() || error instanceof DisposedError) return;
        setStatus({
          phase: "error",
          code: error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : null,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    },
    [openSession],
  );

  useEffect(() => {
    const taskId = ++taskRef.current;
    void runTask(taskId, null);
    return () => {
      // Invalidate the task before tearing the session down, so an await that
      // lands after cleanup can never open another session for a dead route.
      taskRef.current = taskRef.current + 1;
      stopSession(sessionRef.current);
      sessionRef.current = null;
    };
  }, [target.kind, target.tmdbId, target.season, target.episode, attempt, runTask, stopSession]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const pick = useCallback(
    (index: number) => {
      const sorted = streamsRef.current;
      const stream = sorted?.[index];
      if (!stream) return;
      const current = statusRef.current;
      if (
        (current.phase === "session" || current.phase === "ready") &&
        current.stream.uri === stream.uri
      ) {
        return;
      }
      const taskId = ++taskRef.current;
      stopSession(sessionRef.current);
      sessionRef.current = null;
      void runTask(taskId, stream);
    },
    [runTask, stopSession],
  );

  return { status, retry, streams, pick };
}

class DisposedError extends Error {
  constructor() {
    super("disposed");
    this.name = "DisposedError";
  }
}
