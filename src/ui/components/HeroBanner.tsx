// Home hero: full-bleed backdrop of a featured trending title with gradient
// fades into the page, a title-logo treatment, overview and Play / More info.
// Auto-rotates through the featured set (paused on hover, dots to jump).

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Info, Play, Star } from "lucide-react";
import { getMovie, getShow } from "../../api/endpoints";
import type { MediaItem, MovieDetails, ShowDetails } from "../../api/types";
import { pickLogo } from "../pickLogo";
import { captureMode } from "../capture";
import { HeroTrailer, pickTrailer } from "./HeroTrailer";

const ROTATE_MS = 8_000;
const MAX_FEATURED = 5;

interface HeroDetail {
  logo: string | null;
  overview: string | null;
  genres: string[];
  rating: number | null;
  trailerKey: string | null;
}

export function HeroBanner({ items }: { items: MediaItem[] }) {
  const featured = useMemo(
    () =>
      items
        .filter((item) => item.backdrop || item.poster)
        .slice(0, MAX_FEATURED),
    [items],
  );
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [details, setDetails] = useState<Record<string, HeroDetail | "pending">>({});
  const [soundOn, setSoundOn] = useState(false);
  const navigate = useNavigate();

  const active = featured[index % Math.max(featured.length, 1)] ?? null;
  const activeKey = active ? `${active.type}-${active.tmdb_id}` : null;

  // Details (logo, fuller overview) are decoration; fall back to list fields.
  useEffect(() => {
    if (!active) return;
    const key = `${active.type}-${active.tmdb_id}`;
    if (details[key]) return;
    setDetails((current) => ({ ...current, [key]: "pending" }));
    const controller = new AbortController();
    const load =
      active.type === "movie"
        ? getMovie(active.tmdb_id, { signal: controller.signal })
        : getShow(active.tmdb_id, { signal: controller.signal });
    load
      .then((result: MovieDetails | ShowDetails) => {
        setDetails((current) => ({
          ...current,
          [key]: {
            logo: pickLogo(result.images),
            overview: result.overview || active.overview || null,
            genres: result.genres.slice(0, 3),
            rating: result.rating ?? active.rating ?? null,
            trailerKey: pickTrailer(result.videos)?.key ?? null,
          },
        }));
      })
      .catch(() => {
        // Keep the card on its list fields; drop the pending marker so a
        // later visit retries.
        setDetails((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        });
      });
    return () => controller.abort();
    // details is intentionally not a dependency: one fetch per featured title.
  }, [activeKey]);

  // Auto-rotate; paused while hovered, skipped in screenshot mode.
  useEffect(() => {
    if (featured.length < 2 || paused || captureMode) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % featured.length);
    }, ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [featured.length, paused]);

  useEffect(() => {
    if (index >= featured.length) setIndex(0);
  }, [featured.length, index]);

  // Every featured title starts its preview muted again.
  useEffect(() => {
    setSoundOn(false);
  }, [activeKey]);

  if (!active) return null;
  const activeDetail = activeKey ? details[activeKey] : undefined;
  const heroDetail = activeDetail && activeDetail !== "pending" ? activeDetail : null;
  const overview = heroDetail?.overview ?? active.overview ?? "";
  const genres = heroDetail?.genres.length ? heroDetail.genres : active.genres;
  const rating = heroDetail?.rating ?? active.rating ?? null;

  return (
    <section
      className="hero"
      aria-label="Featured"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {featured.map((item) => (
        <div
          key={`${item.type}-${item.tmdb_id}`}
          className={`hero-slide${item === active ? " active" : ""}`}
          aria-hidden={item !== active}
        >
          <img
            className="hero-backdrop"
            src={item.backdrop ?? item.poster ?? undefined}
            alt=""
            loading={item === active ? "eager" : "lazy"}
            draggable={false}
          />
          {!captureMode && item === active && heroDetail?.trailerKey ? (
            <HeroTrailer
              videoKey={heroDetail.trailerKey}
              soundOn={soundOn}
              onSoundChange={setSoundOn}
            />
          ) : null}
          <div className="hero-scrim" aria-hidden />
        </div>
      ))}

      <div className="hero-content">
        {heroDetail?.logo ? (
          <img className="hero-logo" src={heroDetail.logo} alt={active.title} draggable={false} />
        ) : (
          <h1 className="hero-title">{active.title}</h1>
        )}
        <div className="hero-meta">
          {rating ? (
            <span className="hero-rating">
              <Star size={12} aria-hidden /> {rating.toFixed(1)}
            </span>
          ) : null}
          {active.year ? <span className="hero-meta-item">{active.year}</span> : null}
          {genres.slice(0, 2).map((genre) => (
            <span key={genre} className="hero-meta-item">
              {genre}
            </span>
          ))}
        </div>
        {overview ? <p className="hero-overview">{overview}</p> : null}
        <div className="hero-actions">
          <button
            type="button"
            className="btn-primary btn-play"
            onClick={() => navigate(`/player/${active.type}/${active.tmdb_id}`)}
          >
            <Play size={16} aria-hidden /> Play
          </button>
          <button
            type="button"
            className="btn-ghost hero-info"
            onClick={() => navigate(`/title/${active.type}/${active.tmdb_id}`)}
          >
            <Info size={15} aria-hidden /> More info
          </button>
        </div>
      </div>

      {featured.length > 1 && !captureMode ? (
        <div className="hero-dots" role="tablist" aria-label="Featured titles">
          {featured.map((item, dotIndex) => (
            <button
              key={`${item.type}-${item.tmdb_id}`}
              type="button"
              role="tab"
              aria-selected={dotIndex === index}
              aria-label={`Featured: ${item.title}`}
              className={`hero-dot${dotIndex === index ? " active" : ""}`}
              onClick={() => setIndex(dotIndex)}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
