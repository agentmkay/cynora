// Netflix-style hero trailer: a muted, looping YouTube embed layered between
// the hero backdrop and its scrim, fading in only once the embed has actually
// loaded, so a slow engine or a dead video simply leaves the static hero.
//
// Deliberately no YouTube IFrame API: everything flows through the embed URL,
// so the dev (http) and packaged (file://) builds behave identically, no
// remote script is needed, and the app's player volume (cynora.player.volume)
// is never read or written - the trailer always starts muted and sound is
// opt-in per title via a URL swap done inside the user's own click.

import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import type { Video } from "../../api/types";

/** Best hero video: an official Trailer first, then a Teaser. */
export function pickTrailer(videos: Video[] | undefined): Video | null {
  if (!videos?.length) return null;
  return (
    videos.find((video) => video.site === "YouTube" && video.type === "Trailer") ??
    videos.find((video) => video.site === "YouTube" && video.type === "Teaser") ??
    null
  );
}

/** The static backdrop paints first; the embed is inserted a beat later. */
const START_DELAY_MS = 1_500;
/** Quick return once the window is focused and visible again. */
const RESUME_DELAY_MS = 500;
/** A dead embed must never take over the hero: bail back to the static hero. */
const LOAD_TIMEOUT_MS = 10_000;

function embedUrl(key: string, soundOn: boolean): string {
  const params = new URLSearchParams({
    autoplay: "1",
    mute: soundOn ? "0" : "1",
    loop: "1",
    playlist: key,
    controls: "0",
    disablekb: "1",
    playsinline: "1",
    rel: "0",
    iv_load_policy: "3",
    modestbranding: "1",
    fs: "0",
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(key)}?${params.toString()}`;
}

interface HeroTrailerProps {
  videoKey: string;
  soundOn: boolean;
  onSoundChange: (soundOn: boolean) => void;
}

export function HeroTrailer({ videoKey, soundOn, onSoundChange }: HeroTrailerProps) {
  const [inserted, setInserted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Attention-aware lifecycle: the embed is inserted a beat after the slide
  // activates - and only while the window is focused and visible - and is
  // pulled again whenever the window loses focus or is hidden, resuming
  // shortly after focus returns. Rotation and navigation unmount this
  // component outright, which stops playback and its fetches.
  useEffect(() => {
    let timer: number | null = null;
    const clear = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };
    const schedule = (delay: number) => {
      clear();
      timer = window.setTimeout(() => setInserted(true), delay);
    };
    const stop = () => {
      clear();
      setInserted(false);
      setLoaded(false);
    };
    const resumeIfAttended = () => {
      if (document.visibilityState !== "hidden" && document.hasFocus()) schedule(RESUME_DELAY_MS);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else resumeIfAttended();
    };
    if (document.visibilityState === "hidden" || !document.hasFocus()) stop();
    else schedule(START_DELAY_MS);
    window.addEventListener("blur", stop);
    window.addEventListener("focus", resumeIfAttended);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clear();
      window.removeEventListener("blur", stop);
      window.removeEventListener("focus", resumeIfAttended);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Inserted but never loaded (offline, dead video): fall back to the hero.
  useEffect(() => {
    if (!inserted || loaded || failed) return;
    const timer = window.setTimeout(() => setFailed(true), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [inserted, loaded, failed]);

  if (failed) return null;

  return (
    <>
      <div className={`hero-trailer${loaded ? " playing" : ""}`} aria-hidden>
        {inserted ? (
          <iframe
            src={embedUrl(videoKey, soundOn)}
            title="Trailer preview"
            allow="autoplay"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => setLoaded(true)}
          />
        ) : null}
      </div>
      {inserted && loaded ? (
        <button
          type="button"
          className="hero-trailer-sound"
          aria-pressed={soundOn}
          aria-label={soundOn ? "Mute trailer" : "Play trailer sound"}
          title={soundOn ? "Mute trailer" : "Play trailer sound"}
          onClick={() => onSoundChange(!soundOn)}
        >
          {soundOn ? <Volume2 size={18} aria-hidden /> : <VolumeX size={18} aria-hidden />}
        </button>
      ) : null}
    </>
  );
}
