// Player chrome: top gradient (back + title), center play/pause + spinner,
// bottom control bar (seek with hover tooltip and buffered range, volume,
// time, fullscreen). All state comes in via props; hotkeys and the video
// element live in PlayerPage (hotkey feedback = the bar itself, no toast).

import { useRef, useState } from "react";
import {
  ChevronLeft,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Volume,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatClock } from "./format";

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
  /** Current watch speed (0.5x to 2x); the button cycles it. */
  speed: number;
  /** True when the playing version's audio cannot decode here. */
  audioAlert: boolean;
  /** True when the platform picture-in-picture window is available. */
  popOutAvailable: boolean;
  onTogglePlay: () => void;
  onSeek: (seconds: number) => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePopOut: () => void;
  onBack: () => void;
  /** Open/close the versions panel (PlayerPage owns the panel). */
  onOpenSources: () => void;
  /** Step the watch speed to the next value (PlayerPage owns the video). */
  onCycleSpeed: () => void;
}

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
    speed,
    audioAlert,
    popOutAvailable,
    onTogglePlay,
    onSeek,
    onVolume,
    onToggleMute,
    onToggleFullscreen,
    onTogglePopOut,
    onBack,
    onOpenSources,
    onCycleSpeed,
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

  // Muted gets the crossed speaker; unmuted zero volume gets the plain
  // speaker so the two states never look the same.
  const VolumeIcon = muted ? VolumeX : volume === 0 ? Volume : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div className={`player-ui${visible ? " is-visible" : ""}`}>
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
            <span className="player-time-total">{duration > 0 ? formatClock(duration) : "n/a"}</span>
          </div>

          <div className="player-row-spacer" />

          <button
            type="button"
            className="player-btn player-speed-btn"
            onClick={onCycleSpeed}
            aria-label="Watch speed"
            title="Watch speed"
          >
            <span className="player-speed-label">{speed}x</span>
          </button>

          <button
            type="button"
            className={`player-btn player-sources-btn${audioAlert ? " is-alert" : ""}`}
            onClick={onOpenSources}
            aria-label="Versions"
            title="Versions"
          >
            <ListVideo size={22} aria-hidden />
            <span className="player-sources-label">Versions</span>
          </button>

          {popOutAvailable && mediaReady ? (
            <button
              type="button"
              className="player-btn"
              onClick={onTogglePopOut}
              aria-label="Pop out"
              title="Pop out"
            >
              <PictureInPicture2 size={22} aria-hidden />
            </button>
          ) : null}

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
