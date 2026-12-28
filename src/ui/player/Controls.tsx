// Player chrome: top gradient (back + title), center play/pause + spinner,
// bottom control bar (seek with hover tooltip and buffered range, volume,
// time, fullscreen) and the OSD toast. All state comes in via props; hotkeys
// and the video element live in PlayerPage.

import { useRef, useState } from "react";
import {
  ChevronLeft,
  FastForward,
  Maximize,
  Minimize,
  Pause,
  Play,
  Rewind,
  Volume,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatClock } from "./format";

export type OsdIcon =
  | "play"
  | "pause"
  | "volume"
  | "mute"
  | "forward"
  | "rewind"
  | "fullscreen"
  | "exit-fullscreen";

export interface Osd {
  id: number;
  icon: OsdIcon;
  text: string;
}

export interface ControlsProps {
  title: string;
  subtitle: string | null;
  /** There is media attached to the video element (session reached ready). */
  mediaReady: boolean;
  visible: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  muted: boolean;
  fullscreen: boolean;
  osd: Osd | null;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onBack: () => void;
}

const OSD_ICONS: Record<OsdIcon, typeof Play> = {
  play: Play,
  pause: Pause,
  volume: Volume2,
  mute: VolumeX,
  forward: FastForward,
  rewind: Rewind,
  fullscreen: Maximize,
  "exit-fullscreen": Minimize,
};

export function Controls(props: ControlsProps) {
  const {
    title,
    subtitle,
    mediaReady,
    visible,
    playing,
    currentTime,
    duration,
    bufferedEnd,
    volume,
    muted,
    fullscreen,
    osd,
    onTogglePlay,
    onSeek,
    onVolume,
    onToggleMute,
    onToggleFullscreen,
    onBack,
  } = props;

  const [hoverRatio, setHoverRatio] = useState<number | null>(null);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);

  const ratio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const shown = dragRatio ?? ratio;
  const bufferedRatio = duration > 0 ? Math.min(1, bufferedEnd / duration) : 0;

  const ratioFromEvent = (clientX: number): number => {
    const bar = barRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    if (rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const OsdIcon = osd ? OSD_ICONS[osd.icon] : null;
  // Muted gets the crossed speaker; unmuted zero volume gets the plain
  // speaker so the two states never look the same.
  const VolumeIcon = muted ? VolumeX : volume === 0 ? Volume : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className={`player-ui${visible ? " is-visible" : ""}`}>
      {osd && OsdIcon ? (
        <div key={osd.id} className="player-osd" role="status">
          <OsdIcon size={22} aria-hidden />
          <span>{osd.text}</span>
        </div>
      ) : null}

      <header className="player-top">
        <button type="button" className="player-btn player-back" onClick={onBack} aria-label="Back to title">
          <ChevronLeft size={26} aria-hidden />
        </button>
        <div className="player-title">
          <div className="player-title-name">{title}</div>
          {subtitle ? <div className="player-title-sub">{subtitle}</div> : null}
        </div>
      </header>

      <div className="player-center">
        {mediaReady && !playing ? (
          <button
            type="button"
            className="player-bigbtn"
            onClick={onTogglePlay}
            aria-label="Play"
            tabIndex={visible ? 0 : -1}
          >
            <Play size={34} aria-hidden />
          </button>
        ) : null}
      </div>

      <footer className="player-bottom">
        <div
          ref={barRef}
          className="player-seek"
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          aria-valuetext={formatClock(currentTime)}
          tabIndex={0}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            setDragRatio(ratioFromEvent(event.clientX));
          }}
          onPointerMove={(event) => {
            const next = ratioFromEvent(event.clientX);
            setHoverRatio(next);
            if (dragRatio !== null) setDragRatio(next);
          }}
          onPointerLeave={() => setHoverRatio(null)}
          onPointerUp={(event) => {
            const next = dragRatio ?? ratioFromEvent(event.clientX);
            setDragRatio(null);
            if (duration > 0) onSeek(next * duration);
          }}
          onPointerCancel={() => setDragRatio(null)}
        >
          {hoverRatio !== null && duration > 0 ? (
            <span className="player-seek-tooltip" style={{ left: `${hoverRatio * 100}%` }}>
              {formatClock(hoverRatio * duration)}
            </span>
          ) : null}
          <div className="player-seek-track">
            <div className="player-seek-buffered" style={{ width: `${bufferedRatio * 100}%` }} />
            <div className="player-seek-played" style={{ width: `${shown * 100}%` }} />
            <div className="player-seek-knob" style={{ left: `${shown * 100}%` }} />
          </div>
        </div>

        <div className="player-row">
          <button type="button" className="player-btn" onClick={onTogglePlay} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause size={22} aria-hidden /> : <Play size={22} aria-hidden />}
          </button>

          <div className="player-volume">
            <button
              type="button"
              className="player-btn"
              onClick={onToggleMute}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              <VolumeIcon size={22} aria-hidden />
            </button>
            <input
              className="player-volume-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => onVolume(Number(event.target.value))}
              aria-label="Volume"
            />
          </div>

          <div className="player-time">
            <span className="player-time-now">{formatClock(currentTime)}</span>
            <span className="player-time-sep">/</span>
            <span className="player-time-total">{duration > 0 ? formatClock(duration) : "—"}</span>
          </div>

          <div className="player-row-spacer" />

          <button
            type="button"
            className="player-btn"
            onClick={onToggleFullscreen}
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {fullscreen ? <Minimize size={22} aria-hidden /> : <Maximize size={22} aria-hidden />}
          </button>
        </div>
      </footer>
    </div>
  );
}
