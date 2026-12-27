import { Check } from "lucide-react";
import type { Episode, Season } from "../../api/types";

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

function EpisodeRow({ episode, onSelect }: { episode: Episode; onSelect: (episode: Episode) => void }) {
  const resume = resumeFraction(episode);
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
        {resume !== null && (
          <span className="episode-resume" aria-hidden>
            <span style={{ width: `${Math.round(resume * 100)}%` }} />
          </span>
        )}
        {episode.watched ? (
          <span className="episode-watched" title="Watched">
            <Check size={12} strokeWidth={3} aria-hidden />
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
}: {
  season: Season | null;
  loading: boolean;
  onSelect: (episode: Episode) => void;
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
        <EpisodeRow key={episode.tmdb_id} episode={episode} onSelect={onSelect} />
      ))}
    </div>
  );
}
