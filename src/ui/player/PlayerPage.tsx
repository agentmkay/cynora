// /player/:type/:id — full-screen player.
//
// Flow: resolve the target (shows: ?s=&e= query, else the show's newest resume
// point, else S1:E1) -> usePlayback opens the session and surfaces the signed
// stream_url -> the video element uses it VERBATIM -> progress is reported to
// the engine every 20s (keepalive + scrobble) and mirrored into the app-side
// resume store every 5s -> on exit the session is deleted and a final point
// saved. Hotkeys: space play/pause, up/down volume +-5%, left/right seek
// -/+10s, M mute, F fullscreen, Esc back. Every action shows an OSD toast.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { getMovie, getSeason, getShow, reportPlaybackProgress } from "../../api/endpoints";
import type { Stream } from "../../api/types";
import {
  clearResumePoint,
  getResumePoint,
  latestShowResumePoint,
  saveResumePoint,
  type ResumePoint,
} from "../../store/progress";
import { useProfiles } from "../../store/profiles";
import { formatClock, formatRate, streamLabel } from "./format";
import { Controls, type Osd, type OsdIcon } from "./Controls";
import { usePlayback } from "./usePlayback";
import { useUiEvents } from "./useUiEvents";
import "./player.css";

interface PlayerMeta {
  title: string;
  subtitle: string | null;
  poster: string | null;
}

const VOLUME_KEY = "cynora.player.volume";
const MUTED_KEY = "cynora.player.muted";
const SEEK_STEP = 10;
const VOLUME_STEP = 0.05;

function readVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw === null) return 1;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  } catch {
    return 1;
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function PlayerPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeProfile } = useProfiles();

  const routeType = params.type === "show" ? "show" : params.type === "movie" ? "movie" : null;
  const routeId = Number(params.id);
  const valid = routeType !== null && Number.isFinite(routeId) && routeId > 0;

  const startOver = searchParams.get("start") === "1";
  const seasonParam = Number(searchParams.get("s"));
  const episodeParam = Number(searchParams.get("e"));

  const showResume = useMemo(
    () => (routeType === "show" && valid ? latestShowResumePoint(routeId, activeProfile?.id) : null),
    [routeType, routeId, valid, activeProfile?.id],
  );

  const target = useMemo(() => {
    if (routeType === "movie") return { kind: "movie" as const, tmdbId: routeId };
    const season = Number.isFinite(seasonParam) && seasonParam > 0 ? seasonParam : showResume?.season ?? 1;
    const episode = Number.isFinite(episodeParam) && episodeParam > 0 ? episodeParam : showResume?.episode ?? 1;
    return { kind: "show" as const, tmdbId: routeId, season, episode };
  }, [routeType, routeId, seasonParam, episodeParam, showResume]);

  const resumePoint: ResumePoint | null = useMemo(() => {
    if (!valid || startOver) return null;
    if (routeType === "movie") return getResumePoint({ type: "movie", tmdbId: routeId }, activeProfile?.id);
    return getResumePoint(
      {
        type: "show",
        tmdbId: routeId,
        season: target.season,
        episode: target.episode,
      },
      activeProfile?.id,
    );
  }, [valid, startOver, routeType, routeId, target.season, target.episode, activeProfile?.id]);

  const clientIdRef = useRef<string | null>(null);
  if (clientIdRef.current === null) {
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
    clientIdRef.current = `renderer-${random}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  }
  const clientId = clientIdRef.current;

  const { status, retry } = usePlayback(valid ? target : { kind: "movie", tmdbId: 0 }, clientId);
  const { dialog, answer } = useUiEvents(clientId, {
    enabled: valid,
    hasAppResume: () => resumePoint !== null,
  });

  // --- refs mirroring the latest state for stable callbacks -------------------
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const metaRef = useRef<PlayerMeta | null>(null);
  const streamRef = useRef<Stream | null>(null);
  const targetRef = useRef(target);
  targetRef.current = target;
  const resumeRef = useRef(resumePoint);
  resumeRef.current = resumePoint;
  const profileIdRef = useRef(activeProfile?.id);
  profileIdRef.current = activeProfile?.id;
  const playingRef = useRef(false);
  const engineResumeRef = useRef(0);
  const resumeAppliedRef = useRef(false);

  // --- metadata for title overlay + resume store ------------------------------
  const [meta, setMeta] = useState<PlayerMeta | null>(null);
  useEffect(() => {
    metaRef.current = meta;
  }, [meta]);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    let cancelled = false;
    if (routeType === "movie") {
      void getMovie(routeId, { signal: controller.signal })
        .then((details) => {
          if (cancelled) return;
          const minutes = details.runtime;
          setMeta({
            title: details.title,
            subtitle: details.year
              ? `${details.year}${minutes ? ` · ${Math.floor(minutes / 60)}h ${minutes % 60}m` : ""}`
              : null,
            poster: details.poster,
          });
        })
        .catch(() => {
          // Details are decoration; playback itself does not depend on them.
        });
    } else {
      void getShow(routeId, { signal: controller.signal })
        .then(async (details) => {
          if (cancelled) return;
          setMeta({ title: details.title, subtitle: null, poster: details.poster });
          try {
            const season = await getSeason(routeId, target.season ?? 1, { signal: controller.signal });
            if (cancelled) return;
            const episode = season.episodes.find((entry) => entry.episode_number === target.episode);
            setMeta({
              title: details.title,
              subtitle: `S${target.season}:E${target.episode}${episode ? ` · ${episode.name}` : ""}`,
              poster: details.poster,
            });
          } catch {
            // Episode name is decoration; the S:E label is already set.
          }
        })
        .catch(() => {
          // Details are decoration; playback itself does not depend on them.
        });
    }
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [valid, routeType, routeId, target.season, target.episode]);

  // --- video element wiring ----------------------------------------------------
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    streamRef.current = status.phase === "session" || status.phase === "ready" ? status.stream : null;
  }, [status]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (status.phase === "ready") {
      engineResumeRef.current = status.session.resume_s ?? 0;
      if (video.getAttribute("src") !== status.streamUrl) {
        setVideoError(null);
        video.src = status.streamUrl; // signed link used verbatim
        video.load();
        void video.play().catch(() => undefined);
      }
    } else if (video.getAttribute("src")) {
      video.removeAttribute("src");
      video.load();
    }
  }, [status]);

  const saveProgress = useCallback(() => {
    const video = videoRef.current;
    const currentMeta = metaRef.current;
    const currentTarget = targetRef.current;
    if (!video || !currentMeta) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    if (!Number.isFinite(video.currentTime) || video.currentTime <= 0) return;
    saveResumePoint({
      type: currentTarget.kind,
      tmdbId: currentTarget.tmdbId,
      ...(currentTarget.kind === "show"
        ? { season: currentTarget.season, episode: currentTarget.episode }
        : {}),
      positionSec: video.currentTime,
      durationSec: video.duration,
      streamLabel: streamRef.current ? streamLabel(streamRef.current) : "",
      title: currentMeta.title,
      subtitle: currentMeta.subtitle ?? "",
      poster: currentMeta.poster,
      profileId: profileIdRef.current ?? undefined,
    });
  }, []);

  // Mirror into the app-side store while playing.
  useEffect(() => {
    if (status.phase !== "ready") return;
    const id = window.setInterval(saveProgress, 5_000);
    return () => window.clearInterval(id);
  }, [status.phase, saveProgress]);

  // Report to the engine: keepalive + resume point + tracker scrobble.
  const readySessionId = status.phase === "ready" ? status.session.id : null;
  useEffect(() => {
    if (!readySessionId) return;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video) return;
      void reportPlaybackProgress(readySessionId, {
        position_s: Math.floor(video.currentTime || 0),
        duration_s: Math.floor(video.duration || 0),
        paused: video.paused,
      }).catch(() => undefined);
    }, 20_000);
    return () => window.clearInterval(id);
  }, [readySessionId]);

  // Final save when leaving the route (and on pagehide).
  useEffect(() => {
    const onHide = () => saveProgress();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      saveProgress();
    };
  }, [saveProgress]);

  // --- volume -------------------------------------------------------------------
  const [volume, setVolume] = useState(readVolume);
  const [muted, setMuted] = useState(readMuted);
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.volume = volume;
  }, [volume, status.phase]);
  useEffect(() => {
    const video = videoRef.current;
    if (video) video.muted = muted;
  }, [muted, status.phase]);
  useEffect(() => {
    try {
      localStorage.setItem(VOLUME_KEY, String(volume));
      localStorage.setItem(MUTED_KEY, muted ? "1" : "0");
    } catch {
      // Best effort.
    }
  }, [volume, muted]);

  // --- OSD ----------------------------------------------------------------------
  const osdCounter = useRef(0);
  const osdTimer = useRef<number | undefined>(undefined);
  const [osd, setOsd] = useState<Osd | null>(null);
  const showOsd = useCallback((icon: OsdIcon, text: string) => {
    osdCounter.current += 1;
    setOsd({ id: osdCounter.current, icon, text });
    window.clearTimeout(osdTimer.current);
    osdTimer.current = window.setTimeout(() => setOsd(null), 1_500);
  }, []);

  // --- fullscreen -----------------------------------------------------------------
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // --- actions (stable, read state via refs) ---------------------------------------
  const playingRefSync = (video: HTMLVideoElement | null): boolean => Boolean(video && !video.paused && !video.ended);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || !video.src) return;
    if (video.paused) {
      void video.play().catch(() => undefined);
      showOsd("play", "Play");
    } else {
      video.pause();
      saveProgress();
      showOsd("pause", "Pause");
    }
  }, [saveProgress, showOsd]);

  const changeVolume = useCallback(
    (delta: number) => {
      setVolume((current) => {
        const next = Math.min(1, Math.max(0, Number((current + delta).toFixed(2))));
        if (next > 0) setMuted(false);
        showOsd(next === 0 ? "mute" : "volume", `Volume ${Math.round(next * 100)}%`);
        return next;
      });
    },
    [showOsd],
  );

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      showOsd(!current ? "mute" : "volume", !current ? "Muted" : "Unmuted");
      return !current;
    });
  }, [showOsd]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !video.src) return;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      const next = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      video.currentTime = next;
      saveProgress();
      showOsd(delta < 0 ? "rewind" : "forward", `${delta > 0 ? "+" : "−"}${Math.abs(delta)}s · ${formatClock(next)}`);
    },
    [saveProgress, showOsd],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      showOsd("exit-fullscreen", "Exit fullscreen");
      return;
    }
    void rootRef.current?.requestFullscreen().catch(() => undefined);
    showOsd("fullscreen", "Fullscreen");
  }, [showOsd]);

  const goBack = useCallback(() => {
    if (!valid) {
      navigate("/");
      return;
    }
    saveProgress();
    navigate(`/title/${routeType}/${routeId}`);
  }, [navigate, valid, saveProgress, routeType, routeId]);

  // --- hotkeys (capture phase; Space must not re-trigger a focused button) ----------
  const actionsRef = useRef({ togglePlay, changeVolume, toggleMute, seekBy, toggleFullscreen, goBack });
  actionsRef.current = { togglePlay, changeVolume, toggleMute, seekBy, toggleFullscreen, goBack };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const origin = event.target as HTMLElement | null;
      if (origin && (origin.tagName === "INPUT" || origin.tagName === "TEXTAREA" || origin.isContentEditable)) {
        return;
      }
      const actions = actionsRef.current;
      let handled = true;
      switch (event.key) {
        case " ":
        case "Spacebar":
          actions.togglePlay();
          break;
        case "ArrowUp":
          actions.changeVolume(VOLUME_STEP);
          break;
        case "ArrowDown":
          actions.changeVolume(-VOLUME_STEP);
          break;
        case "ArrowLeft":
          actions.seekBy(-SEEK_STEP);
          break;
        case "ArrowRight":
          actions.seekBy(SEEK_STEP);
          break;
        case "m":
        case "M":
          actions.toggleMute();
          break;
        case "f":
        case "F":
          actions.toggleFullscreen();
          break;
        case "Escape":
          if (!document.fullscreenElement) actions.goBack();
          break;
        default:
          handled = false;
      }
      if (handled) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, []);

  // --- controls auto-hide -------------------------------------------------------------
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef<number | undefined>(undefined);
  const pokeControls = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (playingRefSync(videoRef.current)) setControlsVisible(false);
    }, 3_000);
  }, []);
  useEffect(() => {
    const poke = () => pokeControls();
    window.addEventListener("pointermove", poke);
    window.addEventListener("pointerdown", poke);
    pokeControls();
    return () => {
      window.removeEventListener("pointermove", poke);
      window.removeEventListener("pointerdown", poke);
      window.clearTimeout(hideTimer.current);
    };
  }, [pokeControls]);

  // --- video event handlers -------------------------------------------------------------
  const onLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration);
    if (resumeAppliedRef.current) return;
    resumeAppliedRef.current = true;
    const point = resumeRef.current;
    if (point && point.positionSec > 30 && point.positionSec < (video.duration || Number.POSITIVE_INFINITY)) {
      video.currentTime = point.positionSec;
      showOsd("play", `Resumed at ${formatClock(point.positionSec)}`);
    } else if (engineResumeRef.current > 30 && engineResumeRef.current < (video.duration || Number.POSITIVE_INFINITY)) {
      // No app-side point: trust the engine's stored resume position.
      video.currentTime = engineResumeRef.current;
      showOsd("play", `Resumed at ${formatClock(engineResumeRef.current)}`);
    }
  };

  const onVideoProgress = () => {
    const video = videoRef.current;
    if (!video) return;
    const ranges = video.buffered;
    for (let index = 0; index < ranges.length; index += 1) {
      if (ranges.start(index) <= video.currentTime && video.currentTime <= ranges.end(index)) {
        setBufferedEnd(ranges.end(index));
        return;
      }
    }
  };

  const onVideoError = () => {
    const media = videoRef.current?.error;
    if (!media) return; // src removed intentionally (teardown)
    setVideoError(
      media.code === 2
        ? "The stream dropped (network error)."
        : media.code === 3
          ? "The video could not be decoded."
          : media.code === 4
            ? "The stream format is not supported."
            : "The video could not be played.",
    );
  };

  // --- loading state ----------------------------------------------------------------------
  let loadingNote: string | null = null;
  if (status.phase === "starting") loadingNote = status.note;
  if (status.phase === "session") {
    const bits = [
      status.state === "resolving" ? "Resolving torrent" : "Buffering",
      status.session.buffer_progress > 0 ? `${Math.round(status.session.buffer_progress)}%` : null,
      formatRate(status.session.download_rate),
      `${status.session.seeds} seeds`,
    ].filter(Boolean);
    loadingNote = bits.join(" · ");
  }
  const busy =
    status.phase === "starting" ||
    status.phase === "session" ||
    (status.phase === "ready" && videoBuffering && !videoError && playing);

  if (!valid) {
    return (
      <div className="player-root">
        <div className="player-error">
          <div className="player-error-title">Unknown title</div>
          <button type="button" className="btn-primary" onClick={() => navigate("/")}>
            Back home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={`player-root${controlsVisible ? "" : " is-idle"}`}>
      <video
        ref={videoRef}
        className="player-video"
        playsInline
        preload="auto"
        onClick={togglePlay}
        onLoadedMetadata={onLoadedMetadata}
        onDurationChange={() => setDuration(videoRef.current?.duration ?? 0)}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
        onPlay={() => {
          playingRef.current = true;
          setPlaying(true);
          pokeControls();
        }}
        onPause={() => {
          playingRef.current = false;
          setPlaying(false);
          setControlsVisible(true);
          saveProgress();
        }}
        onWaiting={() => setVideoBuffering(true)}
        onPlaying={() => {
          setVideoBuffering(false);
          setPlaying(true);
        }}
        onCanPlay={() => setVideoBuffering(false)}
        onProgress={onVideoProgress}
        onError={onVideoError}
        onEnded={() => {
          playingRef.current = false;
          setPlaying(false);
          setControlsVisible(true);
          if (targetRef.current.kind === "show") {
            clearResumePoint(
              {
                type: "show",
                tmdbId: targetRef.current.tmdbId,
                season: targetRef.current.season,
                episode: targetRef.current.episode,
              },
              profileIdRef.current ?? undefined,
            );
          } else {
            clearResumePoint({ type: "movie", tmdbId: targetRef.current.tmdbId }, profileIdRef.current ?? undefined);
          }
        }}
      />

      {busy ? (
        <div className="player-loading">
          <div className="player-spinner" aria-hidden />
          {loadingNote ? <div className="player-loading-note">{loadingNote}</div> : null}
        </div>
      ) : null}

      {status.phase === "error" || videoError ? (
        <div className="player-error">
          <div className="player-error-title">Playback error</div>
          <p className="player-error-message">{videoError ?? (status.phase === "error" ? status.message : "")}</p>
          <div className="player-error-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setVideoError(null);
                resumeAppliedRef.current = false;
                retry();
              }}
            >
              Try again
            </button>
            <button type="button" className="btn-ghost" onClick={goBack}>
              Back to title
            </button>
          </div>
        </div>
      ) : null}

      <Controls
        title={meta?.title ?? "Now playing"}
        subtitle={meta?.subtitle ?? null}
        mediaReady={status.phase === "ready"}
        visible={controlsVisible || !playing}
        playing={playing}
        currentTime={currentTime}
        duration={duration}
        bufferedEnd={bufferedEnd}
        volume={volume}
        muted={muted}
        fullscreen={fullscreen}
        osd={osd}
        onTogglePlay={togglePlay}
        onSeek={(seconds) => {
          const video = videoRef.current;
          if (!video) return;
          video.currentTime = seconds;
          saveProgress();
        }}
        onVolume={(next) => {
          setVolume(Math.min(1, Math.max(0, next)));
          if (next > 0) setMuted(false);
        }}
        onToggleMute={toggleMute}
        onToggleFullscreen={toggleFullscreen}
        onBack={goBack}
      />

      {dialog ? (
        <div className="player-dialog-scrim">
          <div className="player-dialog" role="dialog" aria-label={dialog.event.title}>
            <div className="player-dialog-title">{dialog.event.title}</div>
            <div className="player-dialog-body">{dialog.event.message}</div>
            {dialog.event.kind === "select" && dialog.event.options ? (
              <div className="player-dialog-actions">
                {dialog.event.options.map((option, index) => (
                  <button
                    key={index}
                    type="button"
                    className="btn-ghost"
                    onClick={() => answer(dialog.event, { selected: [index] })}
                  >
                    {option}
                  </button>
                ))}
              </div>
            ) : null}
            {dialog.event.kind === "input" ? (
              <DialogInput
                hidden={Boolean(dialog.event.hidden)}
                initial={typeof dialog.event.default === "string" ? dialog.event.default : ""}
                onSubmit={(text) => answer(dialog.event, { text })}
              />
            ) : null}
            {dialog.event.kind === "confirm" ? (
              <div className="player-dialog-actions">
                <button type="button" className="btn-primary" onClick={() => answer(dialog.event, { yes: true })}>
                  Yes
                </button>
                <button type="button" className="btn-ghost" onClick={() => answer(dialog.event, { yes: false })}>
                  No
                </button>
              </div>
            ) : null}
            {dialog.event.kind === "notify" || dialog.event.kind === "text" ? (
              <div className="player-dialog-actions">
                <button type="button" className="btn-primary" onClick={() => answer(dialog.event, {})}>
                  OK
                </button>
              </div>
            ) : null}
            {dialog.event.kind === "progress" && dialog.event.progress ? (
              <div className="player-dialog-actions">
                <div className="player-dialog-progress">
                  <div
                    className="player-dialog-progress-fill"
                    style={{ width: `${dialog.event.progress.percent}%` }}
                  />
                </div>
                <button type="button" className="btn-ghost" onClick={() => answer(dialog.event, { cancel: true })}>
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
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
