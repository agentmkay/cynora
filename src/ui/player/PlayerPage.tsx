// /player/:type/:id resolves the target and hands it to the shared session
// store; PlayerSurface (hosted persistently at app level by PlayerHost) plays
// it. One video element for everything: pop-out is the platform-native
// picture-in-picture window around that element, so state, sound and progress
// never fork and browsing the app never touches the decoder.
//
// Flow: resolve the target (shows: ?s=&e= query, else the show's newest resume
// point, else S1:E1) -> usePlayback opens the session and surfaces the signed
// stream_url -> the video element uses it VERBATIM -> progress is reported to
// the engine every 20s (keepalive + scrobble) and mirrored into the app-side
// resume store every 5s -> on exit the session is deleted and a final point
// saved. Hotkeys: space play/pause, up/down volume +-5%, left/right seek
// -/+10s, M mute, F fullscreen, Esc back. Actions poke the control bar; there
// are no on-screen toasts. An undecodable audio track (AC-3/DTS/E-AC-3) plays
// silent: an honest banner plus a Versions panel let the user switch releases.
//
// Extras: a watch speed button (0.5x to 2x on the media element, session
// scoped: every new session starts back at the Settings > Playback default),
// and binge mode (per profile, Settings > Playback): near the end of an
// episode a small countdown card offers the next one, then opens it by
// navigating within this route (the component stays mounted, the session
// swaps under it). The countdown holds while the versions panel, an engine
// dialog or a stream error has the floor, and any replay or jump back
// cancels it.

// The phone remote mirrors this surface over the LAN (event-driven pushes,
// commands land on the same actions the hotkeys use), and the Pop out button
// moves the picture into the platform picture-in-picture window while this
// app-level surface keeps the one video element alive.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import { getMovie, getSeason, getShow, reportPlaybackProgress } from "../../api/endpoints";
import type { SeasonSummary, Stream } from "../../api/types";
import {
  clearResumePoint,
  getResumePoint,
  latestShowResumePoint,
  markWatched,
  saveResumePoint,
  RESUME_COMPLETE_FRACTION,
  type ProgressRef,
  type ResumePoint,
} from "../../store/progress";
import { useProfiles } from "../../store/profiles";
import { PLAYBACK_RATES, useAppSettings, type PlaybackRate } from "../../store/appSettings";
import { EngineDialogBox } from "../components/EngineDialogBox";
import { Splash } from "../components/Splash";
import { formatRate, formatSize, streamLabel } from "./format";
import { audioCompat } from "./audioCompat";
import { Controls } from "./Controls";
import { usePlayback, type PlayerTarget } from "./usePlayback";
import { useWatchJournal } from "./useWatchJournal";
import {
  closePlayerIfOpen,
  openPlayerFromRoute,
  playerUrl,
  setPoppedOut,
} from "./playerSession";
import { useSlow } from "../useSlow";
import { useUiEvents } from "./useUiEvents";
import { setRemoteSource, notifyRemoteChange } from "../remote/remoteBus";
import type { RemoteCommand, RemotePlaybackState } from "../remote/remoteBus";
import "./player.css";

/** The progress/watched-store ref for a playback target (episode-aware for shows). */
function playbackRef(target: PlayerTarget): ProgressRef {
  return target.kind === "show"
    ? { type: "show", tmdbId: target.tmdbId, season: target.season, episode: target.episode }
    : { type: "movie", tmdbId: target.tmdbId };
}

/** Numeric query param in either spelling, or null when absent/empty. */
function parseEpisodeParam(searchParams: URLSearchParams, short: string, long: string): number | null {
  const raw = searchParams.get(short) ?? searchParams.get(long);
  return raw !== null && raw !== "" ? Number(raw) : null;
}

interface PlayerMeta {
  title: string;
  subtitle: string | null;
  poster: string | null;
  /** Genre names, copied into the watch journal when present. */
  genres?: string[];
}

/** The next episode binge mode would open: same show, in season or across. */
interface BingeNext {
  season: number;
  episode: number;
  /** Episode name when the engine listed it, else null. */
  name: string | null;
}

const VOLUME_KEY = "cynora.player.volume";
const MUTED_KEY = "cynora.player.muted";
const SEEK_STEP = 10;
const VOLUME_STEP = 0.05;
/** Seconds the next-episode countdown runs before it opens the episode. */
const BINGE_COUNTDOWN_S = 8;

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

/** The video element cannot decode AC-3, E-AC-3 or DTS on desktop Chromium,
 * on any of the platforms Cynora ships to. Name the user's own in the copy. */
const PLATFORM_LABEL = /Mac/i.test(navigator.userAgent)
  ? "Mac"
  : /Win/i.test(navigator.userAgent)
    ? "Windows"
    : "this device";

/** The platform picture-in-picture window (Electron's Chromium ships it on
 * macOS and Windows). Checked once: the availability does not flip at runtime. */
const PIP_AVAILABLE =
  typeof document !== "undefined" &&
  "pictureInPictureEnabled" in document &&
  document.pictureInPictureEnabled === true;

interface PlayerSurfaceProps {
  /** The title the surface holds (already resolved by the player route). */
  target: PlayerTarget;
  /** True while the video element renders in the picture-in-picture window. */
  poppedOut: boolean;
  /** True when the target was opened with an explicit start from the top. */
  startFromTop: boolean;
  /** Bumped when the surface must restart the current target from the top. */
  startOverNonce: number;
}

export function PlayerSurface({ target, poppedOut, startFromTop, startOverNonce }: PlayerSurfaceProps) {
  const navigate = useNavigate();
  const { activeProfile } = useProfiles();
  const { settings } = useAppSettings();

  const activeProfileId = activeProfile?.id;

  const clientIdRef = useRef<string | null>(null);
  if (clientIdRef.current === null) {
    const random =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2);
    clientIdRef.current = `renderer-${random}`.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  }
  const clientId = clientIdRef.current;

  // Start from the top on request: a target opened with an explicit
  // start-from-top never picks up its resume point.
  const resumePoint: ResumePoint | null = useMemo(() => {
    if (startFromTop) return null;
    if (target.kind === "movie") return getResumePoint({ type: "movie", tmdbId: target.tmdbId }, activeProfileId);
    return getResumePoint(
      {
        type: "show",
        tmdbId: target.tmdbId,
        season: target.season,
        episode: target.episode,
      },
      activeProfileId,
    );
  }, [startFromTop, target.kind, target.tmdbId, target.season, target.episode, activeProfileId]);

  const { status, retry, streams, pick } = usePlayback(target, clientId);
  const { dialog, answer } = useUiEvents(clientId, {
    enabled: true,
    hasAppResume: () => resumePoint !== null,
  });

  // --- audio warning + versions panel -----------------------------------------
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const currentStream: Stream | null =
    status.phase === "session" || status.phase === "ready" ? status.stream : null;
  const currentAudio = currentStream ? audioCompat(currentStream) : null;
  const audioWarning = currentAudio?.compat === "incompatible" ? currentAudio.label : null;
  useEffect(() => {
    // A fresh title should not inherit the open panel of the previous one.
    if (status.phase === "starting") setSourcesOpen(false);
  }, [status.phase]);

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

  // Episode bookkeeping for the phone's next/prev buttons: which seasons the
  // show has and how many episodes the current one lists.
  const [showNav, setShowNav] = useState<{ seasons: SeasonSummary[]; episodeCount: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setBingeNext(null);
    setShowNav(null);
    if (target.kind === "movie") {
      void getMovie(target.tmdbId, { signal: controller.signal })
        .then((details) => {
          if (cancelled) return;
          const minutes = details.runtime;
          setMeta({
            title: details.title,
            subtitle: details.year
              ? `${details.year}${minutes ? ` · ${Math.floor(minutes / 60)}h ${minutes % 60}m` : ""}`
              : null,
            poster: details.poster,
            genres: details.genres,
          });
        })
        .catch(() => {
          // Details are decoration; playback itself does not depend on them.
        });
    } else {
      const seasonNo = target.season ?? 1;
      const episodeNo = target.episode ?? 1;
      void getShow(target.tmdbId, { signal: controller.signal })
        .then(async (details) => {
          if (cancelled) return;
          setMeta({ title: details.title, subtitle: null, poster: details.poster });
          try {
            const season = await getSeason(target.tmdbId, target.season ?? 1, { signal: controller.signal });
            if (cancelled) return;
            const episode = season.episodes.find((entry) => entry.episode_number === episodeNo);
            setMeta({
              title: details.title,
              subtitle: `S${seasonNo}:E${episodeNo}${episode ? ` · ${episode.name}` : ""}`,
              poster: details.poster,
              genres: details.genres,
            });
            setShowNav({
              seasons: details.seasons.filter((entry) => entry.episode_count > 0),
              episodeCount: season.episodes.length,
            });
            // Binge plan: the next episode of the same show, this season
            // first, else the first episode of the next season. Nothing found
            // means no countdown: the episode just ends.
            const next = season.episodes.find((entry) => entry.episode_number === episodeNo + 1);
            if (next) {
              setBingeNext({
                season: seasonNo,
                episode: next.episode_number,
                name: next.name || null,
              });
              return;
            }
            if (season.episodes.length === 0) return;
            try {
              const nextSeason = await getSeason(target.tmdbId, seasonNo + 1, { signal: controller.signal });
              if (cancelled) return;
              const first = nextSeason.episodes[0];
              setBingeNext(
                first
                  ? { season: seasonNo + 1, episode: first.episode_number, name: first.name || null }
                  : null,
              );
            } catch {
              // The next season is not listed (or does not exist): no binge.
            }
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
  }, [target.kind, target.tmdbId, target.season, target.episode]);

  // Watch-time journal for the stats page: one record per visit holding the
  // seconds the video actually advanced. It reuses the details fetched above,
  // so it adds no engine calls.
  useWatchJournal({
    target,
    profileId: activeProfile?.id,
    videoRef,
    readMeta: () => metaRef.current,
  });

  // --- video element wiring ----------------------------------------------------
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [videoBuffering, setVideoBuffering] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  // --- binge + speed state -----------------------------------------------------
  // bingeNext: the episode the countdown would open (null for movies, or when
  // the show has no further episode). bingeCount: seconds left, null when the
  // countdown is not running. videoEnded: the episode ran to the end.
  const [bingeNext, setBingeNext] = useState<BingeNext | null>(null);
  const [bingeCount, setBingeCount] = useState<number | null>(null);
  const [videoEnded, setVideoEnded] = useState(false);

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

  // The persistent surface serves every target in turn: reset the per-title
  // video state so each new episode or film gets its own resume handling.
  const targetKey = useMemo(
    () =>
      target.kind === "show"
        ? `show:${target.tmdbId}:${target.season}:${target.episode}`
        : `movie:${target.tmdbId}`,
    [target.kind, target.tmdbId, target.season, target.episode],
  );
  useEffect(() => {
    resumeAppliedRef.current = false;
    setVideoError(null);
    setDuration(0);
    setBufferedEnd(0);
  }, [targetKey]);

  // A start-over request for the target already playing: rewind the live video.
  const nonceRef = useRef(startOverNonce);
  useEffect(() => {
    if (startOverNonce === nonceRef.current) return;
    nonceRef.current = startOverNonce;
    const video = videoRef.current;
    if (video && video.getAttribute("src")) {
      video.currentTime = 0;
    }
  }, [startOverNonce]);

  const saveProgress = useCallback(() => {
    const video = videoRef.current;
    const currentMeta = metaRef.current;
    const currentTarget = targetRef.current;
    if (!video || !currentMeta) return;
    if (!Number.isFinite(video.duration) || video.duration <= 0) return;
    if (!Number.isFinite(video.currentTime) || video.currentTime <= 0) return;
    const ref = playbackRef(currentTarget);
    saveResumePoint({
      ...ref,
      positionSec: video.currentTime,
      durationSec: video.duration,
      streamLabel: streamRef.current ? streamLabel(streamRef.current) : "",
      title: currentMeta.title,
      subtitle: currentMeta.subtitle ?? "",
      poster: currentMeta.poster,
      profileId: profileIdRef.current ?? undefined,
    });
    // Watched is derived, not guessed: the session has to actually reach ~95%.
    if (video.currentTime >= video.duration * RESUME_COMPLETE_FRACTION) {
      markWatched(ref, profileIdRef.current ?? undefined);
    }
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

  // --- controls auto-hide -------------------------------------------------------------
  // Hotkey feedback lives here: every hotkey action pokes the controls, so
  // the bar (play state, seek knob, time, volume) shows what happened. No
  // separate on-screen toast.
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

  // --- watch speed ---------------------------------------------------------------
  // The control bar cycles 0.5x / 1x / 1.25x / 1.5x / 2x on the media element.
  // Time, resume points and watched detection all read media time, so they
  // stay honest at any speed. The cycle is session scoped: every new playback
  // session (target change) starts back at the persistent default from
  // Settings > Playback, 1x unless she picked one. defaultPlaybackRate carries
  // the speed across src swaps and loads.
  const defaultRate = settings.playbackRate;
  const defaultRateRef = useRef(defaultRate);
  defaultRateRef.current = defaultRate;
  const [speed, setSpeed] = useState<PlaybackRate>(defaultRate);
  const speedTouchedRef = useRef(false);
  // Settings arrive async on app start: follow the loaded default until the
  // speed button is used in this session.
  useEffect(() => {
    if (!speedTouchedRef.current) setSpeed(defaultRateRef.current);
  }, [settings.playbackRate]);
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.defaultPlaybackRate = speed;
    video.playbackRate = speed;
  }, [speed, status.phase]);
  const cycleSpeed = useCallback(() => {
    speedTouchedRef.current = true;
    setSpeed((current) => {
      const index = PLAYBACK_RATES.indexOf(current);
      return PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length] ?? 1;
    });
    pokeControls();
  }, [pokeControls]);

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
    } else {
      video.pause();
      saveProgress();
    }
    pokeControls();
  }, [saveProgress, pokeControls]);

  const changeVolume = useCallback(
    (delta: number) => {
      setVolume((current) => {
        const next = Math.min(1, Math.max(0, Number((current + delta).toFixed(2))));
        if (next > 0) setMuted(false);
        return next;
      });
      pokeControls();
    },
    [pokeControls],
  );

  const toggleMute = useCallback(() => {
    setMuted((current) => !current);
    pokeControls();
  }, [pokeControls]);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (!video || !video.src) return;
      if (!Number.isFinite(video.duration) || video.duration <= 0) return;
      const next = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      video.currentTime = next;
      saveProgress();
      pokeControls();
    },
    [saveProgress, pokeControls],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void rootRef.current?.requestFullscreen().catch(() => undefined);
  }, []);

  const goBack = useCallback(() => {
    const current = targetRef.current;
    saveProgress();
    navigate(`/title/${current.kind}/${current.tmdbId}`);
  }, [navigate, saveProgress]);

  // --- pop-out (native picture-in-picture) ---------------------------------------
  // One video element for everything: the pop-out is the platform window
  // around THIS element, so playback state, sound and progress never fork.
  // The popped flag is set before the request so a route change in the same
  // tick cannot tear the session down; the enter event confirms it.
  const location = useLocation();
  const suppressLeaveRef = useRef(false);
  const poppedRef = useRef(poppedOut);
  poppedRef.current = poppedOut;

  const restorePlayer = useCallback(() => {
    setPoppedOut(false);
    const url = playerUrl(targetRef.current);
    if (location.pathname + location.search !== url) navigate(url);
  }, [location.pathname, location.search, navigate]);

  const popOut = useCallback(() => {
    const video = videoRef.current;
    if (!video || !PIP_AVAILABLE) return;
    if (document.pictureInPictureElement === video) return;
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
      setPoppedOut(true);
      void video.requestPictureInPicture().catch(() => {
        // The window refused (no media ready, or the platform said no): put
        // the player back instead of leaving an invisible session behind.
        if (document.pictureInPictureElement !== video) {
          restorePlayer();
        }
      });
    } catch {
      restorePlayer();
    }
    // Land on a browsable page: the film keeps playing in the pop-out while
    // the title page shows what is on.
    const current = targetRef.current;
    navigate(`/title/${current.kind}/${current.tmdbId}`);
  }, [navigate, restorePlayer]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const enter = () => setPoppedOut(true);
    const leave = () => {
      setPoppedOut(false);
      // A deliberate leave (the app closed the window itself) must not yank
      // the route around; a natural one (its own button, or the film ending)
      // brings the full player back.
      if (suppressLeaveRef.current) {
        suppressLeaveRef.current = false;
        return;
      }
      restorePlayer();
    };
    video.addEventListener("enterpictureinpicture", enter);
    video.addEventListener("leavepictureinpicture", leave);
    return () => {
      video.removeEventListener("enterpictureinpicture", enter);
      video.removeEventListener("leavepictureinpicture", leave);
    };
  }, [restorePlayer]);

  useEffect(() => {
    // The store flag and the platform window can drift (an explicit Play
    // click on a title page while popped out): when the flag says full
    // player but the element is still in the window, leave it deliberately.
    if (poppedOut) return;
    const video = videoRef.current;
    if (!video || document.pictureInPictureElement !== video) return;
    suppressLeaveRef.current = true;
    void document.exitPictureInPicture().catch(() => undefined);
  }, [poppedOut]);

  // The pop-out window's own controls: seek jumps ride on the media session,
  // and the film's name shows in the window.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const jump = (delta: number) => () => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      video.currentTime = Math.min(video.duration, Math.max(0, video.currentTime + delta));
      saveProgress();
    };
    navigator.mediaSession.setActionHandler("seekbackward", jump(-SEEK_STEP));
    navigator.mediaSession.setActionHandler("seekforward", jump(SEEK_STEP));
    return () => {
      try {
        navigator.mediaSession.setActionHandler("seekbackward", null);
        navigator.mediaSession.setActionHandler("seekforward", null);
      } catch {
        // The reset is cosmetic; nothing depends on it.
      }
    };
  }, [saveProgress]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
    navigator.mediaSession.metadata = meta
      ? new MediaMetadata({ title: meta.title, artist: meta.subtitle ?? "" })
      : null;
    return () => {
      navigator.mediaSession.metadata = null;
    };
  }, [meta]);

  // --- hotkeys (capture phase; Space must not re-trigger a focused button) ----------
  const actionsRef = useRef({ togglePlay, changeVolume, toggleMute, seekBy, toggleFullscreen, goBack });
  actionsRef.current = { togglePlay, changeVolume, toggleMute, seekBy, toggleFullscreen, goBack };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Popped out: the keys belong to whatever the user is browsing.
      if (poppedRef.current) return;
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

  // --- binge: next-episode countdown ------------------------------------------------
  // Near the end of an episode (inside the last stretch at about 98 percent,
  // or already ended) a small card counts down 8 seconds and then opens the
  // next episode of the same show by navigating inside this route: the
  // component stays mounted and the session swaps under it. The setting lives
  // on the active profile (Settings > Playback, default on). The countdown
  // holds while the versions panel, an engine dialog or a stream error has
  // the floor, and it never touches the hotkey set: the existing keys keep
  // working, and a replay or a jump back out of the tail cancels it.
  const bingeActive = target.kind === "show" && (activeProfile?.autoPlayNext ?? true);
  const bingeNextRef = useRef(bingeNext);
  bingeNextRef.current = bingeNext;
  const bingeCanceledRef = useRef(false);

  const cancelBinge = useCallback(() => {
    bingeCanceledRef.current = true;
    setBingeCount(null);
  }, []);

  const startNextEpisode = useCallback(() => {
    const next = bingeNextRef.current;
    const current = targetRef.current;
    if (!next || current.kind !== "show") return;
    setBingeCount(null);
    navigate(`/player/show/${current.tmdbId}?s=${next.season}&e=${next.episode}`);
  }, [navigate]);

  // New playback session (target change): countdown, canceled latch and the
  // ended flag reset, and the speed returns to the persistent default.
  useEffect(() => {
    bingeCanceledRef.current = false;
    speedTouchedRef.current = false;
    setBingeCount(null);
    setVideoEnded(false);
    setSpeed(defaultRateRef.current);
    resumeAppliedRef.current = false;
  }, [target.kind, target.tmdbId, target.season, target.episode]);

  // Trigger: read the video element directly, so a stale position left over
  // from the previous episode can never fire the countdown while the next one
  // is still buffering.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const dur = video.duration;
    // A clear move back out of the tail (a replay, or a jump to an earlier
    // spot) means the viewer is still with this episode: cancel a running
    // countdown, or re-arm the offer for the next time the episode ends.
    if (Number.isFinite(dur) && dur > 0 && video.currentTime < dur * 0.9) {
      if (bingeCount !== null) cancelBinge();
      else bingeCanceledRef.current = false;
      return;
    }
    // Already counting: the tick effect owns it from here.
    if (bingeCount !== null) return;
    if (bingeCanceledRef.current || !bingeActive || !bingeNext) return;
    if (status.phase !== "ready" || videoError || sourcesOpen || dialog) return;
    if (!Number.isFinite(dur) || dur <= 0) return;
    const rate = Math.max(0.25, video.playbackRate || 1);
    const remaining = (dur - video.currentTime) / rate;
    if (video.currentTime >= dur * 0.98 && (remaining <= BINGE_COUNTDOWN_S || videoEnded)) {
      setBingeCount(BINGE_COUNTDOWN_S);
    }
    // currentTime and duration are re-fire triggers only; the element above is
    // the source of truth.
  }, [currentTime, duration, playing, videoEnded, bingeNext, bingeActive, bingeCount, videoError, sourcesOpen, dialog, status.phase, cancelBinge]);

  // Tick: one second at a time; holds while something else has the floor.
  useEffect(() => {
    if (bingeCount === null) return;
    if (sourcesOpen || dialog || videoError) return;
    if (bingeCount <= 0) {
      if (bingeNextRef.current) startNextEpisode();
      else cancelBinge();
      return;
    }
    const id = window.setTimeout(() => {
      setBingeCount((current) => (current === null ? null : current - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [bingeCount, sourcesOpen, dialog, videoError, startNextEpisode, cancelBinge]);

  // --- phone remote (the passenger side) --------------------------------------------
  // The page on the phone mirrors this player; its taps land on the same
  // actions the hotkeys use, so no second control path exists. Refs keep the
  // registration stable while the closures are refreshed on every render.
  const remoteProviderRef = useRef<() => RemotePlaybackState | null>(() => null);
  const remoteHandlerRef = useRef<(command: RemoteCommand) => void>(() => {});
  remoteProviderRef.current = () => {
    const video = videoRef.current;
    const phase = status.phase;
    const playingNow = Boolean(video && video.src && !video.paused && !video.ended);
    let remoteStatus: RemotePlaybackState["status"];
    let note: string | null = null;
    if (phase === "starting") {
      remoteStatus = "starting";
      note = status.note;
    } else if (phase === "session") {
      remoteStatus = status.state;
    } else if (phase === "ready") {
      remoteStatus = videoBuffering && playingNow ? "buffering" : playingNow ? "playing" : "paused";
    } else if (phase === "error") {
      remoteStatus = "error";
      note = videoError ?? status.message;
    } else {
      remoteStatus = "idle";
    }
    const episode = targetRef.current.episode ?? 1;
    const nav = showNav;
    const index = nav ? nav.seasons.findIndex((entry) => entry.season_number === targetRef.current.season) : -1;
    const episodeNav = targetRef.current.kind === "show" && nav !== null;
    return {
      status: remoteStatus,
      note,
      title: meta?.title ?? null,
      subtitle: meta?.subtitle ?? null,
      positionSec: video?.currentTime ?? 0,
      durationSec: video && Number.isFinite(video.duration) ? video.duration : 0,
      bufferedEnd,
      playing: playingNow,
      volume,
      muted,
      canPrev: episodeNav && (episode > 1 || index > 0),
      canNext: episodeNav && (episode < (nav?.episodeCount ?? 0) || (index >= 0 && index < (nav?.seasons.length ?? 0) - 1)),
    };
  };

  const goEpisode = async (dir: "next" | "prev"): Promise<void> => {
    const nav = showNav;
    if (!nav || target.kind !== "show") return;
    const season = targetRef.current.season ?? 1;
    const episode = targetRef.current.episode ?? 1;
    const base = `/player/show/${target.tmdbId}`;
    if (dir === "next") {
      if (episode < nav.episodeCount) {
        navigate(`${base}?season=${season}&episode=${episode + 1}`);
        return;
      }
      const index = nav.seasons.findIndex((entry) => entry.season_number === season);
      const next = index >= 0 ? nav.seasons[index + 1] : undefined;
      if (next && next.episode_count > 0) navigate(`${base}?season=${next.season_number}&episode=1`);
      return;
    }
    if (episode > 1) {
      navigate(`${base}?season=${season}&episode=${episode - 1}`);
      return;
    }
    const index = nav.seasons.findIndex((entry) => entry.season_number === season);
    const previous = index > 0 ? nav.seasons[index - 1] : undefined;
    if (!previous) return;
    try {
      // The last episode number comes from the season's own episode list.
      const details = await getSeason(target.tmdbId, previous.season_number);
      const last = details.episodes[details.episodes.length - 1];
      if (last) navigate(`${base}?season=${previous.season_number}&episode=${last.episode_number}`);
    } catch {
      // No season data: the step back stays a no-op instead of guessing.
    }
  };

  remoteHandlerRef.current = (command) => {
    const actions = actionsRef.current;
    const video = videoRef.current;
    switch (command.type) {
      case "toggle-play":
        actions.togglePlay();
        break;
      case "toggle-mute":
        actions.toggleMute();
        break;
      case "toggle-fullscreen":
        actions.toggleFullscreen();
        break;
      case "seek":
        actions.seekBy(command.delta);
        break;
      case "seek-to":
        if (video && video.src && Number.isFinite(video.duration) && video.duration > 0) {
          video.currentTime = Math.min(Math.max(0, command.seconds), video.duration);
          saveProgress();
          pokeControls();
        }
        break;
      case "volume":
        actions.changeVolume(command.delta);
        break;
      case "episode":
        void goEpisode(command.dir);
        break;
    }
  };

  useEffect(() => {
    setRemoteSource({
      provider: () => remoteProviderRef.current(),
      handler: (command) => remoteHandlerRef.current(command),
    });
    return () => setRemoteSource(null);
  }, []);

  // Live mirror for phones: every media event pokes the bus (throttled in
  // the bridge). Media events keep firing while the window sits behind
  // others, which background timers do not.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let last = 0;
    const poke = () => {
      const now = Date.now();
      if (now - last < 200) return;
      last = now;
      notifyRemoteChange();
    };
    const names = [
      "timeupdate",
      "play",
      "pause",
      "volumechange",
      "waiting",
      "playing",
      "canplay",
      "seeked",
      "ended",
      "durationchange",
    ];
    for (const name of names) video.addEventListener(name, poke);
    return () => {
      for (const name of names) video.removeEventListener(name, poke);
    };
  }, []);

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
    } else if (engineResumeRef.current > 30 && engineResumeRef.current < (video.duration || Number.POSITIVE_INFINITY)) {
      // No app-side point: trust the engine's stored resume position.
      video.currentTime = engineResumeRef.current;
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
  // Long waits (resolving a torrent, buffering) swap the spinner for popcorn.
  const busySlow = useSlow(busy);

  return (
    <div
      ref={rootRef}
      className={`player-root${controlsVisible ? "" : " is-idle"}${poppedOut ? " is-popped-out" : ""}`}
    >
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
          setVideoEnded(false);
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
          setVideoEnded(true);
          setControlsVisible(true);
          // A session that ran to the end is watched; the resume point is not
          // needed any more (keep both stores consistent for this profile).
          const ref = playbackRef(targetRef.current);
          markWatched(ref, profileIdRef.current ?? undefined);
          clearResumePoint(ref, profileIdRef.current ?? undefined);
          // Ended in the pop-out: the window closes itself, bring the full
          // player back so the ended state is visible.
          if (poppedRef.current) {
            restorePlayer();
          }
        }}
      />

      {busy ? (
        <div className="player-loading">
          {busySlow ? (
            <Splash variant="inline" size={72} />
          ) : (
            <div className="player-spinner" aria-hidden />
          )}
          {loadingNote ? <div className="player-loading-note">{loadingNote}</div> : null}
        </div>
      ) : null}

      {audioWarning ? (
        <div className="player-audio-note" role="status">
          <span>
            This version's audio ({audioWarning}) isn't supported on {PLATFORM_LABEL}, so it plays
            silent.
          </span>
          <button type="button" className="player-audio-note-btn" onClick={() => setSourcesOpen(true)}>
            Versions
          </button>
        </div>
      ) : null}

      {bingeCount !== null && bingeNext ? (
        <div className="player-binge" role="group" aria-label="Next episode countdown">
          <div className="player-binge-title">
            {bingeCount > 0 ? `Next episode in ${bingeCount}s` : "Starting the next episode"}
          </div>
          <div className="player-binge-sub">
            {`S${bingeNext.season}:E${bingeNext.episode}`}
            {bingeNext.name ? ` · ${bingeNext.name}` : ""}
          </div>
          <div className="player-binge-actions">
            <button type="button" className="player-binge-play" onClick={startNextEpisode}>
              Play now
            </button>
            <button type="button" className="player-binge-cancel" onClick={cancelBinge}>
              Cancel
            </button>
          </div>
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
        speed={speed}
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
        onOpenSources={() => setSourcesOpen((open) => !open)}
        onCycleSpeed={cycleSpeed}
        audioAlert={audioWarning !== null}
        popOutAvailable={PIP_AVAILABLE}
        onTogglePopOut={popOut}
      />

      {sourcesOpen ? (
        <div className="player-sources">
          <div className="player-sources-head">
            <div className="player-sources-title">Versions</div>
            <button
              type="button"
              className="player-sources-close"
              onClick={() => setSourcesOpen(false)}
              aria-label="Close versions"
            >
              <X size={18} aria-hidden />
            </button>
          </div>
          <p className="player-sources-note">
            Films with playable sound come first. Audio labels come from the engine, or from the
            release name when it doesn't report one.
          </p>
          <div className="player-sources-list">
            {(streams ?? []).map((stream, index) => {
              const info = audioCompat(stream);
              const isCurrent = currentStream?.uri === stream.uri;
              const meta = [
                stream.resolution,
                stream.rip,
                stream.codec,
                `${stream.seeds} seeds`,
                formatSize(stream.size_bytes),
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <button
                  key={`${stream.info_hash ?? "stream"}-${index}`}
                  type="button"
                  className={`player-source-row${isCurrent ? " is-current" : ""}`}
                  onClick={() => {
                    pick(index);
                    setSourcesOpen(false);
                  }}
                >
                  <div className="player-source-name">{stream.name}</div>
                  <div className="player-source-meta">{meta}</div>
                  <div className="player-source-tags">
                    {isCurrent ? <span className="player-source-tag is-now">Now playing</span> : null}
                    {info.label ? <span className="player-source-tag">{info.label}</span> : null}
                    {info.compat === "incompatible" ? (
                      <span className="player-source-tag is-warn">silent on {PLATFORM_LABEL}</span>
                    ) : null}
                    {info.compat === "compatible" ? (
                      <span className="player-source-tag is-ok">plays sound</span>
                    ) : null}
                  </div>
                </button>
              );
            })}
            {!streams ? <div className="player-source-empty">The version list is still loading.</div> : null}
          </div>
        </div>
      ) : null}

      {dialog ? (
        <EngineDialogBox event={dialog.event} onAnswer={(body) => answer(dialog.event, body)} />
      ) : null}
    </div>
  );
}

/**
 * The player route: resolves the target from the URL and hands it to the
 * shared session store (the persistent surface at app level does the rest).
 * Renders nothing itself while the target is valid; the surface is already
 * covering the screen.
 */
export function PlayerPage() {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { activeProfile } = useProfiles();

  const routeType = params.type === "show" ? "show" : params.type === "movie" ? "movie" : null;
  const routeId = Number(params.id);
  const valid = routeType !== null && Number.isFinite(routeId) && routeId > 0;

  const startOver = searchParams.get("start") === "1";
  // Episode rows link ?season=&episode=; the resume link uses ?s=&e=. Accept
  // both spellings, and let season 0 (specials) through - but a missing or
  // empty param must not read as 0 (Number(null) === 0): fall back instead.
  const seasonParam = parseEpisodeParam(searchParams, "s", "season");
  const episodeParam = parseEpisodeParam(searchParams, "e", "episode");

  const showResume = useMemo(
    () => (routeType === "show" && valid ? latestShowResumePoint(routeId, activeProfile?.id) : null),
    [routeType, routeId, valid, activeProfile?.id],
  );

  const target = useMemo(() => {
    if (routeType === "movie") return { kind: "movie" as const, tmdbId: routeId };
    const season =
      seasonParam !== null && Number.isFinite(seasonParam) && seasonParam >= 0
        ? seasonParam
        : showResume?.season ?? 1;
    const episode =
      episodeParam !== null && Number.isFinite(episodeParam) && episodeParam > 0
        ? episodeParam
        : showResume?.episode ?? 1;
    return { kind: "show" as const, tmdbId: routeId, season, episode };
  }, [routeType, routeId, seasonParam, episodeParam, showResume]);

  const targetKey = useMemo(
    () =>
      target.kind === "show"
        ? `show:${target.tmdbId}:${target.season}:${target.episode}`
        : `movie:${target.tmdbId}`,
    [target],
  );

  // One visit key per route entry: a ref (it survives StrictMode's simulated
  // remount of the same mount) mints a new key whenever the route changes,
  // and the store treats a repeat of the same key as an already processed
  // visit rather than a second, conflicting one.
  const visitRef = useRef<{ routeKey: string; visitKey: string } | null>(null);
  const location = useLocation();
  const routeKey = `${location.pathname}${location.search}`;

  useEffect(() => {
    if (!valid) return;
    if (visitRef.current?.routeKey !== routeKey) {
      visitRef.current = {
        routeKey,
        visitKey: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`,
      };
    }
    const decision = openPlayerFromRoute(target, { startOver, visitKey: visitRef.current.visitKey });
    if (decision === "redirect") {
      // A play link reached the player route while the film is popped out:
      // switch the pop-out over and land on a browsable page instead of a
      // blank one behind the window.
      navigate(`/title/${target.kind}/${target.tmdbId}`, { replace: true });
    }
  }, [valid, targetKey, startOver, routeKey]);

  // Leaving the route closes the session (deferred, StrictMode safe). A
  // popped-out film keeps playing; closing it is the pop-out window's own
  // exit or the app quitting.
  useEffect(() => {
    return () => {
      closePlayerIfOpen();
    };
  }, []);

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
  return null;
}
