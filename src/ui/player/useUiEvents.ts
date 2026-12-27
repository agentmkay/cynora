// Engine dialogs for the player: long-polls /ui/events with the playback
// client_id and keeps the newest open question in state for the dialog UI.
//
// Answer policy (keeps playback moving when nobody is watching the dialog):
// - resume confirms: answer at once - "no" when the app has its own resume
//   point (the player seeks client-side itself), "yes" otherwise (accept the
//   engine's resume point);
// - other confirms with a default: auto-answer the default after 12s;
// - notify/text: OK dismisses, auto after 8s;
// - select/input/progress: manual only.
// First answer wins server-side; late answers get 410 and are ignored.

import { useCallback, useEffect, useRef, useState } from "react";
import { answerUiRequest, UiEventPoller, type UiEvent } from "../../api/uiEvents";

const AUTO_CONFIRM_MS = 12_000;
const AUTO_DISMISS_MS = 8_000;

export interface EngineDialog {
  event: UiEvent;
}

export function useUiEvents(
  clientId: string,
  options: { enabled: boolean; hasAppResume: () => boolean },
): {
  dialog: EngineDialog | null;
  answer: (event: UiEvent, answer: { yes?: boolean; selected?: number[]; text?: string; cancel?: boolean }) => void;
} {
  const [dialog, setDialog] = useState<EngineDialog | null>(null);
  const hasAppResumeRef = useRef(options.hasAppResume);
  hasAppResumeRef.current = options.hasAppResume;

  const sendAnswer = useCallback(
    (event: UiEvent, answer: { yes?: boolean; selected?: number[]; text?: string; cancel?: boolean }) => {
      void answerUiRequest(event.id, { client_id: clientId, ...answer }).catch(() => undefined);
      setDialog((current) => (current?.event.id === event.id ? null : current));
    },
    [clientId],
  );

  useEffect(() => {
    if (!options.enabled) return;
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number): void => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    const poller = new UiEventPoller(clientId, (_batch, event) => {
      if (event.kind === "cancelled") {
        setDialog((current) => (current?.event.id === event.id ? null : current));
        return;
      }
      if (event.kind === "progress") return; // engine-side progress dialogs are not surfaced yet
      setDialog({ event });

      if (event.kind === "confirm") {
        const text = `${event.title} ${event.message}`.toLowerCase();
        if (text.includes("resume")) {
          // Decided app-side: resume from the store when we have one, else trust the engine.
          sendAnswer(event, { yes: !hasAppResumeRef.current() });
          return;
        }
        if (typeof event.default === "boolean") {
          later(() => sendAnswer(event, { yes: event.default as boolean }), AUTO_CONFIRM_MS);
        }
        return;
      }
      if (event.kind === "notify" || event.kind === "text") {
        // "text" events are closed with any answer.
        later(() => sendAnswer(event, {}), AUTO_DISMISS_MS);
      }
    });
    poller.start();
    return () => {
      poller.stop();
      for (const id of timers) window.clearTimeout(id);
    };
    // options is read via closure on purpose; clientId drives the loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, options.enabled, sendAnswer]);

  return { dialog, answer: sendAnswer };
}
