// Watch-time journal wiring for the player route.
//
// One journal session per visit: it opens on mount (or target change),
// accumulates real playback seconds from timeupdate, and closes on target
// change, unmount or pagehide. Details the route already fetched (title,
// genres) are folded in as they arrive: the journal adds no engine calls.
// Seeks are excluded by capping every tick at one second of content time.

import { useEffect, useRef, type RefObject } from "react";
import {
  journalClose,
  journalMeta,
  journalPersist,
  journalStart,
  journalWatched,
} from "../../store/watchSessions";
import type { PlayerTarget } from "./usePlayback";

/** A single timeupdate may add at most one second: real playback advances
 * less than that between ticks, so only seeks get clipped. */
const TICK_CAP_SEC = 1;
/** Completion mirrors the watched-mark rule (about 95% of the runtime). */
const COMPLETE_FRACTION = 0.95;
/** How often a running session is flushed to storage (crash safety). */
const PERSIST_MS = 30_000;

export interface JournalMeta {
  title: string;
  genres?: string[];
}

export interface WatchJournalInput {
  target: PlayerTarget;
  /** Sessions are per profile; the profiles gate guarantees one. */
  profileId: string | undefined;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Latest details the route fetched (null until they land). */
  readMeta: () => JournalMeta | null;
}

export function useWatchJournal({ target, profileId, videoRef, readMeta }: WatchJournalInput): void {
  // readMeta is captured in a ref so the session effect keys on the target
  // alone, not on the fresh callback identity of every render.
  const readMetaRef = useRef(readMeta);
  readMetaRef.current = readMeta;
  // Latest position and duration seen on timeupdate, for completion.
  const playbackRef = useRef({ position: 0, duration: 0 });

  const targetKey = `${target.kind}:${target.tmdbId}:${target.season ?? ""}:${target.episode ?? ""}:${profileId ?? ""}`;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !profileId) return;
    journalStart({
      profileId,
      type: target.kind,
      tmdbId: target.tmdbId,
      season: target.season,
      episode: target.episode,
    });
    playbackRef.current = { position: 0, duration: 0 };

    let lastTime = video.currentTime;
    const onTimeUpdate = () => {
      const current = video.currentTime;
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      if (!video.paused && !video.ended && current > lastTime) {
        journalWatched(Math.min(current - lastTime, TICK_CAP_SEC), video.playbackRate);
      }
      lastTime = current;
      playbackRef.current = { position: current, duration };
    };
    video.addEventListener("timeupdate", onTimeUpdate);

    const persistTimer = window.setInterval(() => {
      journalMeta(readMetaRef.current());
      journalPersist();
    }, PERSIST_MS);

    const close = () => {
      const meta = readMetaRef.current();
      const { position, duration } = playbackRef.current;
      const completed = duration > 0 && position >= duration * COMPLETE_FRACTION;
      journalClose({ completed, title: meta?.title, genres: meta?.genres });
    };
    const onHide = () => close();
    window.addEventListener("pagehide", onHide);

    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      window.clearInterval(persistTimer);
      window.removeEventListener("pagehide", onHide);
      close();
    };
    // targetKey covers every identity a session is keyed on; the rest are
    // stable refs.
  }, [targetKey, videoRef]);
}
