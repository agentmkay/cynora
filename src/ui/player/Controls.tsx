// Player chrome: top gradient (back + title), center play/pause + spinner,
// bottom control bar (seek with hover tooltip and buffered range, volume,
// time, fullscreen). All state comes in via props; hotkeys and the video
// element live in PlayerPage (hotkey feedback = the bar itself, no toast).
//
// The bar is two groups, not one strip: transport on the left (play/pause,
// mute + volume, time), session controls on the right (speed, versions,
// pop-out, fullscreen) with a divider between. Comfort comes from the bar's
// own height and padding, the group gaps and the accent hover tint. At
// compact widths the labels and slider shorten, and past the collapse point
// speed/versions/pop-out fold into a small "More" menu (same handlers, no
// second control path); fullscreen widens the padding instead of stretching.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ChevronLeft,
  ListVideo,
  Maximize,
  Minimize,
  MoreVertical,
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
  const [viewportW, setViewportW] = useState(() => (typeof window === "undefined" ? 1400 : window.innerWidth));
  const [moreOpen, setMoreOpen] = useState(false);
  const barRef = useRef<HTMLDivElement | null>(null);

  // Breakpoints ride on the real viewport, so the same state covers a resized
  // window and element fullscreen (which widens the viewport).
  useEffect(() => {
    const onResize = () => setViewportW(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const compact = viewportW <= 1240;
  const collapsed = viewportW <= 1060;

  // A click anywhere outside the More menu and its button closes it.
  useEffect(() => {
    if (!moreOpen || !collapsed) return;
    const onDown = (event: PointerEvent) => {
      const origin = event.target as HTMLElement | null;
      if (origin && origin.closest(".player-more, .player-more-btn")) return;
      setMoreOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [moreOpen, collapsed]);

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
    <div className={`player-ui${visible ? " is-visible" : ""}${fullscreen ? " is-fullscreen" : ""}`}>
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

      <footer
        className={`player-bottom${fullscreen ? " is-fullscreen" : ""}${compact ? " is-compact" : ""}`}
      >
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
          <div className="player-group player-group-transport">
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
                style={{ "--vol": `${muted ? 0 : Math.round(volume * 100)}%` } as CSSProperties}
                onChange={(event) => onVolume(Number(event.target.value))}
                aria-label="Volume"
              />
            </div>

            <div className="player-time">
              <span className="player-time-now">{formatClock(currentTime)}</span>
              <span className="player-time-sep">/</span>
              <span className="player-time-total">{duration > 0 ? formatClock(duration) : "n/a"}</span>
            </div>
          </div>

          <div className="player-row-spacer" />

          {!collapsed ? <div className="player-divider" aria-hidden /> : null}

          {!collapsed ? (
            <div className="player-group player-group-session">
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
            </div>
          ) : null}

          {collapsed ? (
            <button
              type="button"
              className={`player-btn player-more-btn${audioAlert ? " is-alert" : ""}`}
              onClick={() => setMoreOpen((open) => !open)}
              aria-label="More controls"
              aria-expanded={moreOpen}
            >
              <MoreVertical size={22} aria-hidden />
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

      {collapsed && moreOpen ? (
        <div className="player-more" role="menu" aria-label="More playback controls">
          <button type="button" role="menuitem" className="player-more-row" onClick={onCycleSpeed}>
            <span className="player-more-label">Watch speed</span>
            <span className="player-more-value">{speed}x</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="player-more-row"
            onClick={() => {
              setMoreOpen(false);
              onOpenSources();
            }}
          >
            <ListVideo size={20} aria-hidden />
            <span className="player-more-label">Versions</span>
          </button>
          {popOutAvailable && mediaReady ? (
            <button
              type="button"
              role="menuitem"
              className="player-more-row"
              onClick={() => {
                setMoreOpen(false);
                onTogglePopOut();
              }}
            >
              <PictureInPicture2 size={20} aria-hidden />
              <span className="player-more-label">Pop out</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
