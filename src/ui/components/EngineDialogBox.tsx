// Engine question dialog, shared by the player and the app shell. Renders one
// /ui/events event: select options, text input, yes/no confirm, OK-able
// notices, and progress with cancel.

import { useState } from "react";
import type { UiEvent } from "../../api/uiEvents";

export type UiAnswerBody = {
  yes?: boolean;
  selected?: number[];
  text?: string;
  cancel?: boolean;
};

export function EngineDialogBox(props: {
  event: UiEvent;
  onAnswer: (body: UiAnswerBody) => void;
  /** "shell" floats the dialog over any screen (position: fixed). */
  variant?: "player" | "shell";
}) {
  const { event, onAnswer, variant = "player" } = props;
  return (
    <div className={variant === "shell" ? "engine-dialog-scrim" : "player-dialog-scrim"}>
      <div className="player-dialog" role="dialog" aria-label={event.title}>
        <div className="player-dialog-title">{event.title}</div>
        <div className="player-dialog-body">{event.message}</div>
        {event.kind === "select" && event.options ? (
          <div className="player-dialog-actions">
            {event.options.map((option, index) => (
              <button
                key={index}
                type="button"
                className="btn-ghost"
                onClick={() => onAnswer({ selected: [index] })}
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}
        {event.kind === "input" ? (
          <DialogInput
            hidden={Boolean(event.hidden)}
            initial={typeof event.default === "string" ? event.default : ""}
            onSubmit={(text) => onAnswer({ text })}
          />
        ) : null}
        {event.kind === "confirm" ? (
          <div className="player-dialog-actions">
            <button type="button" className="btn-primary" onClick={() => onAnswer({ yes: true })}>
              Yes
            </button>
            <button type="button" className="btn-ghost" onClick={() => onAnswer({ yes: false })}>
              No
            </button>
          </div>
        ) : null}
        {event.kind === "notify" || event.kind === "text" ? (
          <div className="player-dialog-actions">
            <button type="button" className="btn-primary" onClick={() => onAnswer({})}>
              OK
            </button>
          </div>
        ) : null}
        {event.kind === "progress" && event.progress ? (
          <div className="player-dialog-actions">
            <div className="player-dialog-progress">
              <div className="player-dialog-progress-fill" style={{ width: `${event.progress.percent}%` }} />
            </div>
            <button type="button" className="btn-ghost" onClick={() => onAnswer({ cancel: true })}>
              Cancel
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DialogInput(props: { hidden: boolean; initial: string; onSubmit: (text: string) => void }) {
  const [value, setValue] = useState(props.initial);
  return (
    <form
      className="player-dialog-form"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit(value);
      }}
    >
      <input
        className="player-dialog-input"
        type={props.hidden ? "password" : "text"}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoFocus
      />
      <button type="submit" className="btn-primary">
        OK
      </button>
    </form>
  );
}
