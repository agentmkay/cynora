// Shared state for the pop-out player: which title the persistent surface
// holds and whether it is popped out to the native picture-in-picture window.
//
// The player surface lives at app level (PlayerHost) so the single video
// element survives route changes. The player route drives this store:
// openPlayer() when the route mounts, closePlayerIfOpen() when it leaves with
// no pop-out active. Other features only read, so playback state stays in one
// place and nothing fights over the session.

import { useSyncExternalStore } from "react";
import type { PlayerTarget } from "./usePlayback";

export interface PlayerSessionState {
  /** The title the persistent player surface holds, or null when closed. */
  target: PlayerTarget | null;
  /** True while the video element renders in the picture-in-picture window. */
  poppedOut: boolean;
  /** True when the current target was opened with an explicit start from the top. */
  startFromTop: boolean;
  /** Monotonic counter, bumped when openPlayerFromRoute() is asked to restart the current target from the top. */
  startOverNonce: number;
  /** Route visit that last opened or switched the target: StrictMode remounts of the same visit must not re-process. */
  visitKey: string | null;
}

let state: PlayerSessionState = {
  target: null,
  poppedOut: false,
  startFromTop: false,
  startOverNonce: 0,
  visitKey: null,
};
const listeners = new Set<() => void>();
let closeTimer: number | undefined;

function emit(): void {
  for (const listener of listeners) listener();
}

function setState(patch: Partial<PlayerSessionState>): void {
  const next = { ...state, ...patch };
  if (
    next.target === state.target &&
    next.poppedOut === state.poppedOut &&
    next.startFromTop === state.startFromTop &&
    next.startOverNonce === state.startOverNonce
  ) {
    return;
  }
  state = next;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePlayerSession(): PlayerSessionState {
  return useSyncExternalStore(subscribe, () => state);
}

export function getPlayerSession(): PlayerSessionState {
  return state;
}

/** Read-only check for other features: a film is open, popped out or not. */
export function isPlayerActive(): boolean {
  return state.target !== null;
}

export function sameTarget(a: PlayerTarget, b: PlayerTarget): boolean {
  if (a.kind !== b.kind || a.tmdbId !== b.tmdbId) return false;
  return (a.season ?? -1) === (b.season ?? -1) && (a.episode ?? -1) === (b.episode ?? -1);
}

/** The player route for a target, used when the full surface must come back. */
export function playerUrl(target: PlayerTarget): string {
  if (target.kind === "show") {
    const season = target.season ?? 1;
    const episode = target.episode ?? 1;
    return `/player/show/${target.tmdbId}?s=${season}&e=${episode}`;
  }
  return `/player/movie/${target.tmdbId}`;
}

/**
 * Open (or switch) the player for one player-route visit. Returns
 * "redirect" when a popped-out session switched to a new target: the route
 * must then hand back to a browsable page instead of showing a blank one
 * behind the pop-out window.
 *
 * Same visit key with the same target is a StrictMode remount of an already
 * processed visit: a no-op. Opening the target that already plays keeps the
 * session and brings the full surface back (with startOver it also rewinds).
 * Opening a different one (another episode, another film) keeps the pop-out
 * and switches what it plays.
 */
export function openPlayerFromRoute(
  target: PlayerTarget,
  options: { startOver?: boolean; visitKey: string },
): "redirect" | null {
  window.clearTimeout(closeTimer);
  closeTimer = undefined;
  if (
    state.visitKey === options.visitKey &&
    state.target !== null &&
    sameTarget(state.target, target)
  ) {
    return null;
  }
  if (state.target && sameTarget(state.target, target)) {
    if (options.startOver === true) {
      setState({ startOverNonce: state.startOverNonce + 1, poppedOut: false, visitKey: options.visitKey });
    } else if (state.poppedOut) {
      setState({ poppedOut: false, visitKey: options.visitKey });
    } else {
      setState({ visitKey: options.visitKey });
    }
    return null;
  }
  const wasPopped = state.poppedOut;
  setState({ target, startFromTop: options.startOver === true, visitKey: options.visitKey });
  return wasPopped ? "redirect" : null;
}

export function setPoppedOut(value: boolean): void {
  setState({ poppedOut: value });
}

/**
 * Close the player when it is open and not popped out. Deferred by one tick
 * so a StrictMode mount, cleanup, remount cycle cannot tear a fresh session
 * down (the remount's openPlayer cancels the pending close).
 */
export function closePlayerIfOpen(): void {
  window.clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => {
    closeTimer = undefined;
    if (state.target !== null && !state.poppedOut) {
      setState({ target: null, poppedOut: false });
    }
  }, 0);
}
