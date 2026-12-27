// Continue-watching row: poster cards with a red progress bar underneath and
// a "Resume" / "X min left" label. Newest first, max 12, dismissible.
// Clicking a card routes to the player, /player/:type/:id.

import { useEffect } from "react";
import { NavLink } from "react-router-dom";
import { X } from "lucide-react";
import { useContinueWatching } from "../../store/continueWatching";
import type { ResumePoint } from "../../store/progressContract";
import { captureMode, captureReadyOnce } from "../capture";

export function ContinueWatchingSection() {
  const { items, loading, dismiss } = useContinueWatching();

  useEffect(() => {
    if (!captureMode || loading || items.length === 0) return;
    const timer = window.setTimeout(() => captureReadyOnce("resume-row"), 250);
    return () => window.clearTimeout(timer);
  }, [loading, items.length]);

  if (!loading && items.length === 0) return null;

  return (
    <section className="section resume-section" aria-label="Continue watching">
      <div className="section-head">
        <h2 className="section-title">Continue watching</h2>
        {items.length > 0 && <span className="section-count">{items.length}</span>}
      </div>
      {loading ? (
        <div className="resume-row" aria-hidden>
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="resume-card">
              <div className="skeleton-poster" />
              <div className="skeleton-caption" />
            </div>
          ))}
        </div>
      ) : (
        <div className="resume-row">
          {items.map((point) => (
            <ResumeCard key={point.id} point={point} onDismiss={dismiss} />
          ))}
        </div>
      )}
    </section>
  );
}

function remainingMinutes(point: ResumePoint): number | null {
  if (point.durationSeconds === null || point.durationSeconds <= 0) return null;
  const left = Math.ceil((point.durationSeconds - point.positionSeconds) / 60);
  return Math.max(1, left);
}

function ResumeCard({
  point,
  onDismiss,
}: {
  point: ResumePoint;
  onDismiss: (id: string) => void;
}) {
  const minutes = remainingMinutes(point);
  const episodePrefix = point.episode ? `S${point.episode.season}:E${point.episode.number} · ` : "";

  return (
    <div className="resume-card">
      <div className="poster-hit">
        <NavLink
          to={`/player/${point.kind}/${point.tmdbId}`}
          className="poster-link"
          title={`Resume ${point.title}`}
        >
          <span className="poster-frame">
            {point.poster ? (
              <img
                className="poster-img"
                src={point.poster}
                alt={point.title}
                loading="lazy"
                draggable={false}
              />
            ) : (
              <span className="poster-fallback" aria-hidden>
                {point.title.slice(0, 1)}
              </span>
            )}
          </span>
          <span className="resume-bar" aria-hidden>
            <span
              className="resume-bar-fill"
              style={{ width: `${Math.round(point.progress * 100)}%` }}
            />
          </span>
          <span className="poster-caption">
            <span className="poster-title">{point.title}</span>
            <span className="resume-label">
              {episodePrefix}
              {minutes ? `${minutes} min left` : "Resume"}
            </span>
          </span>
        </NavLink>
        <button
          type="button"
          className="resume-dismiss"
          aria-label={`Remove ${point.title} from continue watching`}
          onClick={() => onDismiss(point.id)}
        >
          <X size={13} aria-hidden />
        </button>
      </div>
    </div>
  );
}
