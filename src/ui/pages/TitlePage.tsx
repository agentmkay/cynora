import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getMovie, getShow } from "../../api/endpoints";
import type { MovieDetails, ShowDetails } from "../../api/types";

type Details = MovieDetails | ShowDetails;

function isMovie(details: Details): details is MovieDetails {
  return "release_date" in details;
}

function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function TitlePage() {
  const params = useParams();
  const navigate = useNavigate();
  const type = params.type;
  const id = Number(params.id);
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if ((type !== "movie" && type !== "show") || !Number.isFinite(id) || id <= 0) {
      setError("Unknown title");
      return;
    }
    const controller = new AbortController();
    setDetails(null);
    setError(null);
    const load =
      type === "movie"
        ? getMovie(id, { signal: controller.signal })
        : getShow(id, { signal: controller.signal });
    load
      .then((result) => setDetails(result))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      });
    return () => controller.abort();
  }, [type, id]);

  if (error) {
    return (
      <div className="page-note">
        <p>That title could not be loaded. {error}</p>
        <Link className="btn-ghost" to="/">
          Back home
        </Link>
      </div>
    );
  }

  if (!details) {
    return (
      <div aria-hidden>
        <div className="skeleton-hero" />
        <div className="title-body">
          <div className="skeleton-poster title-poster" />
          <div className="title-info">
            <div className="skeleton-line wide" />
            <div className="skeleton-line" />
            <div className="skeleton-line narrow" />
          </div>
        </div>
      </div>
    );
  }

  const meta = [
    details.year,
    isMovie(details)
      ? details.runtime
        ? formatRuntime(details.runtime)
        : null
      : `${details.number_of_seasons} ${details.number_of_seasons === 1 ? "season" : "seasons"}`,
    details.rating ? details.rating.toFixed(1) : null,
  ].filter(Boolean) as string[];

  return (
    <article className="title">
      <div className="title-hero">
        {details.backdrop ? <img src={details.backdrop} alt="" aria-hidden /> : null}
      </div>
      <div className="title-body">
        <div className="title-poster">
          {details.poster ? <img src={details.poster} alt={details.title} /> : null}
        </div>
        <div className="title-info">
          <h1 className="title-name">{details.title}</h1>
          <div className="title-meta">{meta.join(" · ")}</div>
          {details.genres.length > 0 && (
            <div className="title-genres">{details.genres.join(" · ")}</div>
          )}
          {details.tagline ? <div className="title-tagline">{details.tagline}</div> : null}
          <p className="title-overview">{details.overview}</p>
          <div className="title-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate(`/player/${type}/${id}`)}
            >
              Play
            </button>
          </div>
          <p className="title-note">Detail pages ship in wave two. This is the seam preview.</p>
        </div>
      </div>
    </article>
  );
}
