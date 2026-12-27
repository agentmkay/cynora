// App-wide engine dialog answering: any /ui/events question the engine raises
// outside the player is answered per the player agent's auto-answer policy, so
// a first-run dialog never hangs the app, and select/input questions get a
// visible dialog. On the player route the player owns dialog UI and answering
// (questions go to every client and the first answer wins), so this layer
// stays passive there.

import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { answerUiRequest, UiEventPoller, type UiEvent } from "../../api/uiEvents";
import { EngineDialogBox, type UiAnswerBody } from "./EngineDialogBox";

const AUTO_CONFIRM_MS = 12_000;
const AUTO_DISMISS_MS = 8_000;
const CLIENT_ID = "cynora-shell";

export function ShellUiEvents() {
  const location = useLocation();
  const [dialog, setDialog] = useState<UiEvent | null>(null);

  const answer = useCallback((event: UiEvent, body: UiAnswerBody): void => {
    void answerUiRequest(event.id, { client_id: CLIENT_ID, ...body }).catch(() => undefined);
    setDialog((current) => (current?.id === event.id ? null : current));
  }, []);

  useEffect(() => {
    const timers = new Set<number>();
    const later = (fn: () => void, ms: number): void => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
    };

    const poller = new UiEventPoller(
      CLIENT_ID,
      (_batch, event) => {
        if (event.kind === "cancelled") {
          setDialog((current) => (current?.id === event.id ? null : current));
          return;
        }
        if (event.kind === "progress") return; // engine-side progress dialogs are not surfaced yet
        setDialog(event);

        if (event.kind === "confirm") {
          // Confirm with a default: auto-answer it after the grace period. The
          // player answers its own resume questions at once (first answer
          // wins server-side), so a live player always beats this layer.
          if (typeof event.default === "boolean") {
            later(() => answer(event, { yes: event.default as boolean }), AUTO_CONFIRM_MS);
          } else {
            later(() => answer(event, { yes: true }), AUTO_CONFIRM_MS);
          }
        }
        if (event.kind === "notify" || event.kind === "text") {
          // "text" events are closed with any answer.
          later(() => answer(event, {}), AUTO_DISMISS_MS);
        }
      },
      () => undefined,
    );
    poller.start();
    return () => {
      poller.stop();
      for (const id of timers) window.clearTimeout(id);
    };
  }, [answer]);

  // The player route owns dialog UI; never answer or render there.
  if (location.pathname.startsWith("/player/")) return null;
  if (!dialog) return null;
  return <EngineDialogBox event={dialog} variant="shell" onAnswer={(body) => answer(dialog, body)} />;
}
