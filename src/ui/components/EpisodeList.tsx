import { Check } from "lucide-react";
import type { Episode, Season } from "../../api/types";
import { getResumePoint, isWatched } from "../../store/progress";

function formatAirDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatRuntime(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

function resumeFraction(episode: Episode): number | null {
  if (!episode.resume_s || !episode.runtime || episode.runtime <= 0) return null;
  return Math.min(1, episode.resume_s / (episode.runtime * 60));
}

function EpisodeRow({
  episode,
  showTmdbId,
  profileId,
  onSelect,
}: {
  episode: Episode;
  /** Show id for the app-side watched/resume store; null skips local reads. */
  showTmdbId: number | null;
  profileId: string | null;
  onSelect: (episode: Episode) => void;
}) {
  const ref =
    showTmdbId === null
      ? null
      : {
          type: "show" as const,
          tmdbId: showTmdbId,
          season: episode.season_number,
          episode: episode.episode_number,
        };
  // Engine watched fields exist only with a linked tracker; the app-side
  // store covers a tracker-less engine. Either source is real data.
  const watched =
    Boolean(episode.watched) || (ref !== null && isWatched(ref, profileId ?? undefined));
  const localPoint = ref !== null ? getResumePoint(ref, profileId ?? undefined) : null;
  const localFraction =
    localPoint && localPoint.durationSec > 0
      ? Math.min(1, localPoint.positionSec / localPoint.durationSec)
      : null;
  const resume = resumeFraction(episode) ?? localFraction;
  return (
    <button type="button" role="listitem" className="episode-row" onClick={() => onSelect(episode)}>
      <span className="episode-still">
        {episode.still ? (
          <img src={episode.still} alt="" loading="lazy" draggable={false} />
        ) : (
          <span className="episode-still-fallback" aria-hidden>
            {episode.episode_number}
          </span>
        )}
        {watched ? (
          <span className="episode-watched" title="Watched">
            <Check size={12} strokeWidth={3} aria-hidden />
          </span>
        ) : resume !== null ? (
          <span className="episode-resume" aria-hidden>
            <span style={{ width: `${Math.round(resume * 100)}%` }} />
          </span>
        ) : null}
      </span>
      <span className="episode-body">
        <span className="episode-head">
          <span className="episode-number">{episode.episode_number}</span>
          <span className="episode-name">{episode.name || "Untitled"}</span>
          <span className="episode-meta">
            {[
              formatAirDate(episode.air_date),
              formatRuntime(episode.runtime),
              episode.rating ? episode.rating.toFixed(1) : null,
            ]
              .filter(Boolean)
              .join("  ·  ")}
          </span>
        </span>
        {episode.overview ? <span className="episode-overview">{episode.overview}</span> : null}
      </span>
    </button>
  );
}

export function EpisodeList({
  season,
  loading,
  onSelect,
  showTmdbId,
  profileId,
}: {
  season: Season | null;
  loading: boolean;
  onSelect: (episode: Episode) => void;
  /** Show id feeding the app-side watched/resume store (title page passes it). */
  showTmdbId?: number;
  /** Active profile id; local watched state is per profile. */
  profileId?: string;
}) {
  if (loading || !season) {
    return (
      <div className="episode-list" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="episode-row skeleton-row">
            <span className="episode-still skeleton-still" />
            <span className="episode-body">
              <span className="skeleton-line" style={{ width: "46%" }} />
              <span className="skeleton-line" style={{ width: "88%" }} />
              <span className="skeleton-line narrow" />
            </span>
          </div>
        ))}
      </div>
    );
  }
  if (season.episodes.length === 0) {
    return <div className="page-note">No episodes listed for this season yet.</div>;
  }
  return (
    <div className="episode-list" role="list">
      {season.episodes.map((episode) => (
        <EpisodeRow
          key={episode.tmdb_id}
          episode={episode}
          showTmdbId={showTmdbId ?? null}
          profileId={profileId ?? null}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
