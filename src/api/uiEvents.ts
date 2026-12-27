// Typed client for the engine's UI-event channel (/ui/events + /ui/requests).
// Playback questions (resume, keep-or-delete files) go to a client_id over
// long-poll; answers are POSTed back. Schemas hand-written from
// src/api/openapi.snapshot.yaml (UIEventBatch, UIEvent, UIAnswer).

import { request } from "./client";

export type UiEventKind =
  | "notify"
  | "confirm"
  | "select"
  | "input"
  | "text"
  | "progress"
  | "cancelled";

export interface UiEvent {
  /** Request id for questions and progress; use it in the answer URL. */
  id: string;
  seq: number;
  kind: UiEventKind;
  title: string;
  message: string;
  /** Choices of a `select`. */
  options?: string[];
  /** Pre-checked option indexes of a `select`. */
  preselect?: number[];
  /** A `select` answered with several indexes. */
  multi?: boolean;
  /** What Elementum assumes on timeout: a boolean for `confirm`, initial text for `input`. */
  default?: unknown;
  /** An `input` is a password. */
  hidden?: boolean;
  /** Seconds until the question expires. */
  timeout_s?: number;
  progress?: UiProgress;
}

export interface UiProgress {
  id: string;
  percent: number;
  heading: string;
  line: string;
  done: boolean;
}

export interface UiEventBatch {
  seq: number;
  epoch: string;
  events: UiEvent[];
}

export interface UiAnswer {
  client_id: string;
  yes?: boolean;
  selected?: number[];
  text?: string;
  cancel?: boolean;
}

/** Long-poll once. Resolves null on 204 (nothing within `wait`). */
export function pollUiEvents(
  params: {
    clientId: string;
    since?: number;
    epoch?: string;
    wait?: number;
    signal?: AbortSignal;
  },
): Promise<UiEventBatch | null> {
  const { clientId, since, epoch, wait = 25, signal } = params;
  return request<UiEventBatch | null>("/ui/events", {
    params: { client_id: clientId, since, epoch, wait },
    signal,
    timeoutMs: (wait + 10) * 1_000,
  });
}

/** Answer a question, or cancel a progress dialog. 410 = answered/expired elsewhere. */
export function answerUiRequest(id: string, body: UiAnswer): Promise<void> {
  return request<void>(`/ui/requests/${id}`, { method: "POST", body, timeoutMs: 10_000 });
}

export type UiEventListener = (batch: UiEventBatch, event: UiEvent) => void;

/**
 * Reconnecting long-poll loop. One request open at a time (engine rule);
 * tracks `since`/`epoch` across calls and resets on an engine restart.
 */
export class UiEventPoller {
  private controller: AbortController | null = null;
  private stopped = true;
  private since: number | undefined;
  private epoch: string | undefined;

  constructor(
    private readonly clientId: string,
    private readonly onEvent: UiEventListener,
    private readonly onError?: (error: unknown) => void,
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.loop();
  }

  stop(): void {
    this.stopped = true;
    this.controller?.abort();
    this.controller = null;
  }

  private async loop(): Promise<void> {
    while (!this.stopped) {
      this.controller = new AbortController();
      try {
        const batch = await pollUiEvents({
          clientId: this.clientId,
          since: this.since,
          epoch: this.epoch,
          wait: 25,
          signal: this.controller.signal,
        });
        if (this.stopped) return;
        if (batch) {
          // On an epoch change the server already replays recent events, so
          // simply continuing from the returned seq is correct in both cases.
          this.since = batch.seq;
          this.epoch = batch.epoch;
          for (const event of batch.events) {
            this.onEvent(batch, event);
          }
        }
      } catch (error) {
        if (this.stopped || this.controller.signal.aborted) return;
        this.onError?.(error);
        await new Promise((resolve) => setTimeout(resolve, 3_000));
      }
    }
  }
}
