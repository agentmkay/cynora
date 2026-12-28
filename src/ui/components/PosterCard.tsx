import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { NavLink, useNavigate } from "react-router-dom";
import { Check, Info, Play, Plus } from "lucide-react";
import type { MediaItem } from "../../api/types";
import { isWatched } from "../../store/progress";
import { useProfiles } from "../../store/profiles";

const SHOW_DELAY_MS = 380;
const HIDE_GRACE_MS = 140;
const POPUP_WIDTH = 300;
const POPUP_EST_HEIGHT = 220;
const VIEWPORT_MARGIN = 12;

interface PopupPos {
  top: number;
  left: number;
  above: boolean;
}

export function PosterCard({
  item,
  rail = false,
  quickInfo = false,
}: {
  item: MediaItem;
  /** Fixed-width card for horizontal rails (home rows). */
  rail?: boolean;
  /** Show the hover quick-info card (rails only). */
  quickInfo?: boolean;
}) {
  const { activeProfile, watchlistHas, watchlistAdd, watchlistRemove } = useProfiles();
  const navigate = useNavigate();
  const saved = watchlistHas(item.type, item.tmdb_id);
  // Watched is only knowable for movies: a show's badge would need episode
  // data the poster doesn't carry, so shows stay unbadged (honest, not faked).
  // The engine's own watched flag counts when a tracker is linked.
  const watched =
    item.type === "movie" &&
    (Boolean(item.watched) ||
      isWatched({ type: "movie", tmdbId: item.tmdb_id }, activeProfile?.id));

  const cardRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const showTimer = useRef<number | undefined>(undefined);
  const [popup, setPopup] = useState<PopupPos | null>(null);

  const clearTimers = () => {
    window.clearTimeout(showTimer.current);
    window.clearTimeout(hideTimer.current);
  };

  useEffect(() => {
    const hide = () => {
      clearTimers();
      setPopup(null);
    };
    // Scrolling or resizing moves the anchored card; close instead of chasing.
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
      clearTimers();
    };
  }, []);

  const positionPopup = (): PopupPos | null => {
    const card = cardRef.current;
    if (!card) return null;
    const rect = card.getBoundingClientRect();
    if (rect.width === 0) return null;
    const left = Math.min(
      Math.max(rect.left + rect.width / 2 - POPUP_WIDTH / 2, VIEWPORT_MARGIN),
      window.innerWidth - POPUP_WIDTH - VIEWPORT_MARGIN,
    );
    const below = rect.bottom + 10;
    if (below + POPUP_EST_HEIGHT <= window.innerHeight - VIEWPORT_MARGIN) {
      return { top: below, left, above: false };
    }
    return { top: rect.top - 10, left, above: true };
  };

  const scheduleShow = () => {
    if (!quickInfo) return;
    clearTimers();
    showTimer.current = window.setTimeout(() => {
      setPopup(positionPopup());
    }, SHOW_DELAY_MS);
  };

  const scheduleHide = () => {
    clearTimers();
    hideTimer.current = window.setTimeout(() => setPopup(null), HIDE_GRACE_MS);
  };

  const cancelHide = () => clearTimers();

  // A click anywhere on the card navigates; never leave the popup behind.
  const onClick = (event: ReactMouseEvent) => {
    clearTimers();
    setPopup(null);
    void event;
  };

  const metaBits = [item.year?.toString() ?? null, item.genres[0] ?? null].filter(Boolean).join(" · ");

  return (
    <div
      ref={cardRef}
      className={`poster-card${rail ? " rail" : ""}`}
      onMouseEnter={scheduleShow}
      onMouseLeave={scheduleHide}
      onClick={onClick}
    >
      <div className="poster-hit">
        <NavLink to={`/title/${item.type}/${item.tmdb_id}`} className="poster-link" title={item.title}>
          <span className="poster-frame">
            {item.poster ? (
              <img
                className="poster-img"
                src={item.poster}
                alt={item.title}
                loading="lazy"
                draggable={false}
              />
            ) : (
              <span className="poster-fallback" aria-hidden>
                {item.title.slice(0, 1)}
              </span>
            )}
            {watched ? (
              <span className="poster-watched" title="Watched">
                <Check size={11} strokeWidth={3} aria-hidden />
              </span>
            ) : null}
          </span>
          <span className="poster-caption">
            <span className="poster-title">{item.title}</span>
            {item.year ? <span className="poster-year">{item.year}</span> : null}
          </span>
        </NavLink>
        <button
          type="button"
          className={`poster-add${saved ? " saved" : ""}`}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (saved) {
              watchlistRemove(item.type, item.tmdb_id);
            } else {
              watchlistAdd({
                type: item.type,
                tmdbId: item.tmdb_id,
                title: item.title,
                year: item.year,
                poster: item.poster,
              });
            }
          }}
        >
          {saved ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
        </button>
      </div>

      {/* Portal to body: the hover card must escape the scroll container's
          clipping box (fixed positioning alone is not enough inside it). */}
      {popup &&
        createPortal(
          <div
            className="poster-quickinfo"
            style={{ left: popup.left, top: popup.top, transform: popup.above ? "translateY(-100%)" : undefined }}
            role="presentation"
            onMouseEnter={cancelHide}
            onMouseLeave={scheduleHide}
          >
            <div className="quickinfo-title">{item.title}</div>
            {metaBits ? <div className="quickinfo-meta">{metaBits}</div> : null}
            {item.rating ? (
              <div className="quickinfo-rating">
                <span className="meta-rating">{item.rating.toFixed(1)}</span>
              </div>
            ) : null}
            {item.overview ? <p className="quickinfo-overview">{item.overview}</p> : null}
            <div className="quickinfo-actions">
              <button
                type="button"
                className="btn-primary quickinfo-play"
                onClick={(event) => {
                  event.stopPropagation();
                  navigate(`/player/${item.type}/${item.tmdb_id}`);
                }}
              >
                <Play size={13} aria-hidden /> Play
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={(event) => {
                  event.stopPropagation();
                  navigate(`/title/${item.type}/${item.tmdb_id}`);
                }}
              >
                <Info size={13} aria-hidden /> More info
              </button>
              <button
                type="button"
                className={`icon-btn quickinfo-save${saved ? " saved" : ""}`}
                aria-pressed={saved}
                aria-label={saved ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
                onClick={(event) => {
                  event.stopPropagation();
                  if (saved) {
                    watchlistRemove(item.type, item.tmdb_id);
                  } else {
                    watchlistAdd({
                      type: item.type,
                      tmdbId: item.tmdb_id,
                      title: item.title,
                      year: item.year,
                      poster: item.poster,
                    });
                  }
                }}
              >
                {saved ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
