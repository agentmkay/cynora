// A tiny in-renderer bus between the phone remote and whatever is on screen.
// The player page registers itself while it exists; the RemoteBridge polls
// it and ships snapshots to the main process, which forwards commands back.

export interface RemotePlaybackState {
  /** What the phone shows in its note line. */
  status: "idle" | "starting" | "resolving" | "buffering" | "playing" | "paused" | "error";
  note: string | null;
  title: string | null;
  subtitle: string | null;
  positionSec: number;
  durationSec: number;
  bufferedEnd: number;
  playing: boolean;
  volume: number;
  muted: boolean;
  canPrev: boolean;
  canNext: boolean;
}

export type RemoteCommand =
  | { type: "toggle-play" }
  | { type: "toggle-mute" }
  | { type: "toggle-fullscreen" }
  | { type: "seek"; delta: number }
  | { type: "seek-to"; seconds: number }
  | { type: "volume"; delta: number }
  | { type: "episode"; dir: "next" | "prev" };

type RemoteProvider = () => RemotePlaybackState | null;
type RemoteHandler = (command: RemoteCommand) => void;

let provider: RemoteProvider | null = null;
let handler: RemoteHandler | null = null;

/** The player mounts (and unmounts) itself here; null clears it. */
export function setRemoteSource(next: { provider: RemoteProvider; handler: RemoteHandler } | null): void {
  provider = next?.provider ?? null;
  handler = next?.handler ?? null;
}

export function currentRemoteState(): RemotePlaybackState | null {
  return provider ? provider() : null;
}

export function dispatchRemoteCommand(command: RemoteCommand): void {
  handler?.(command);
}

/** Players call this whenever the picture moves, so phones stay live even
 * when Chromium throttles background timers on an occluded window. */
const changeListeners = new Set<() => void>();

export function onRemoteChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

export function notifyRemoteChange(): void {
  for (const listener of changeListeners) listener();
}
