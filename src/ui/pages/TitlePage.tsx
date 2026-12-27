import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Clock, Play, RotateCcw, Star } from "lucide-react";
import { getMovie, getSeason, getShow } from "../../api/endpoints";
import type {
  CastMember,
  CrewMember,
  Episode,
  Images,
  MovieDetails,
  Season,
  SeasonSummary,
  ShowDetails,
} from "../../api/types";
import { readMediaProgress, type ProgressSnapshot } from "../../store/progress";
import { EpisodeList } from "../components/EpisodeList";
import { ScrollRow } from "../components/ScrollRow";

type Details = MovieDetails | ShowDetails;

function isMovie(details: Details): details is MovieDetails {
  return "release_date" in details;
}

function formatRuntime(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** Preferred logo image: English first, then language-free, then whatever exists. */
function pickLogo(images: Images | undefined): string | null {
  const logos = images?.logos ?? [];
  return (
    logos.find((logo) => logo.language === "en")?.url ??
    logos.find((logo) => logo.language === null)?.url ??
    logos[0]?.url ??
    null
  );
}

/** Local progress store is not wired yet; snapshot stays empty until it lands. */
const progressSnapshot: ProgressSnapshot = {};

interface RowPerson {
  tmdb_id: number;
  name: string;
  profile: string | null;
  sub: string;
}

function toRowPerson(member: CastMember | CrewMember, sub: string): RowPerson {
  return { tmdb_id: member.tmdb_id, name: member.name, profile: member.profile, sub };
}

export function TitlePage() {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const type = params.type;
  const id = Number(params.id);

  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [season, setSeason] = useState<Season | null>(null);
  const [seasonLoading, setSeasonLoading] = useState(false);

  const validRoute = (type === "movie" || type === "show") && Number.isFinite(id) && id > 0;
  const isShow = type === "show" && validRoute;
  const seasons: SeasonSummary[] =
    isShow && details && !isMovie(details) ? details.seasons : [];
  const requestedSeason = Number(searchParams.get("s"));
  const selectedSeason = seasons.find((entry) => entry.season_number === requestedSeason)
    ?.season_number ??
    (seasons.some((entry) => entry.season_number === 1)
      ? 1
      : seasons[0]?.season_number);

  useEffect(() => {
    if (!validRoute || (type !== "movie" && type !== "show")) {
      setError("Unknown title");
      return;
    }
    const controller = new AbortController();
    setDetails(null);
    setSeason(null);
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
  }, [type, id, validRoute]);

  useEffect(() => {
    if (!isShow || selectedSeason === undefined) return;
    const controller = new AbortController();
    setSeasonLoading(true);
    getSeason(id, selectedSeason, { signal: controller.signal })
      .then((result) => {
        setSeason(result);
        setSeasonLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setSeason(null);
        setSeasonLoading(false);
        console.error("season load failed:", cause);
      });
    return () => controller.abort();
  }, [isShow, id, selectedSeason]);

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
        <div className="cast-strip">
          <div className="skeleton-avatar" />
          <div className="skeleton-avatar" />
          <div className="skeleton-avatar" />
          <div className="skeleton-avatar" />
          <div className="skeleton-avatar" />
          <div className="skeleton-avatar" />
        </div>
      </div>
    );
  }

  const logoUrl = pickLogo(details.images);
  const runtime = isMovie(details) ? details.runtime : details.episode_runtime;
  const meta = [
    details.year?.toString() ?? null,
    isMovie(details)
      ? details.runtime
        ? formatRuntime(details.runtime)
        : null
      : `${details.number_of_seasons} ${details.number_of_seasons === 1 ? "season" : "seasons"}`,
    isMovie(details) ? null : details.status,
  ].filter(Boolean) as string[];

  const storeProgress = readMediaProgress(progressSnapshot, type === "show" ? "show" : "movie", id);
  const apiProgress = details.progress && details.progress > 0 ? details.progress : null;
  const resumeProgress = storeProgress?.progress ?? apiProgress;

  const directors = details.crew
    .filter((member: CrewMember) => member.department === "Directing" && member.job === "Director")
    .map((member) => member.name);
  const crewHighlights = details.crew
    .filter((member) => member.department === "Directing" || member.department === "Writing")
    .slice(0, 8);
  const castRow: RowPerson[] = [
    ...details.cast.slice(0, 18).map((member) => toRowPerson(member, member.character)),
    ...crewHighlights.map((member) => toRowPerson(member, member.job)),
  ];

  const selectSeason = (seasonNumber: number) => {
    setSearchParams({ s: String(seasonNumber) }, { replace: true });
  };

  const playEpisode = (episode: Episode) => {
    navigate(`/player/show/${id}?season=${episode.season_number}&episode=${episode.episode_number}`);
  };

  return (
    <article className="title">
      <div className="title-hero">
        {details.backdrop ? <img src={details.backdrop} alt="" aria-hidden /> : null}
        <div className="title-hero-inner">
          {logoUrl ? (
            <img className="title-logo" src={logoUrl} alt={details.title} draggable={false} />
          ) : (
            <h1 className="title-logo-text">{details.title}</h1>
          )}
          <div className="title-meta-row">
            {details.rating ? (
              <span className="meta-rating">
                <Star size={12} aria-hidden /> {details.rating.toFixed(1)}
              </span>
            ) : null}
            {meta.map((entry) => (
              <span key={entry} className="meta-chip">
                {entry}
              </span>
            ))}
            {details.genres.slice(0, 3).map((genre) => (
              <span key={genre} className="meta-chip genre">
                {genre}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="title-body">
        <div className="title-poster">
          {details.poster ? <img src={details.poster} alt={details.title} /> : null}
        </div>
        <div className="title-info">
          {!logoUrl && <h1 className="title-name">{details.title}</h1>}
          {details.tagline ? <div className="title-tagline">{details.tagline}</div> : null}
          <p className="title-overview">{details.overview}</p>
          {directors.length > 0 && (
            <div className="title-credit">Directed by {directors.join(", ")}</div>
          )}
          <div className="title-actions">
            <button
              type="button"
              className="btn-primary btn-play"
              onClick={() => navigate(`/player/${type}/${id}`)}
            >
              <Play size={15} aria-hidden /> Play
            </button>
            {resumeProgress !== null && (
              <button
                type="button"
                className="btn-ghost btn-resume"
                title="Continue from where you stopped"
                onClick={() => navigate(`/player/${type}/${id}`)}
              >
                <RotateCcw size={14} aria-hidden /> Resume
              </button>
            )}
            {runtime && !isMovie(details) ? (
              <span className="btn-quiet">
                <Clock size={13} aria-hidden /> {formatRuntime(runtime)} per episode
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {castRow.length > 0 && (
        <section className="section title-section">
          <div className="section-head">
            <h2 className="section-title">Cast &amp; crew</h2>
            <span className="section-count">{castRow.length}</span>
          </div>
          <ScrollRow ariaLabel="Cast and crew">
            {castRow.map((person, index) => (
              <Link
                key={`${person.tmdb_id}-${index}`}
                to={`/person/${person.tmdb_id}`}
                className="person-card"
                role="listitem"
              >
                <span className="person-photo">
                  {person.profile ? (
                    <img src={person.profile} alt="" loading="lazy" draggable={false} />
                  ) : (
                    <span className="person-fallback" aria-hidden>
                      {person.name.slice(0, 1)}
                    </span>
                  )}
                </span>
                <span className="person-name">{person.name}</span>
                <span className="person-sub">{person.sub}</span>
              </Link>
            ))}
          </ScrollRow>
        </section>
      )}

      {isShow && (
        <section className="section title-section">
          <div className="section-head">
            <h2 className="section-title">Episodes</h2>
            <span className="season-picker">
              <label className="season-picker-label" htmlFor="season-select">
                Season
              </label>
              <select
                id="season-select"
                className="season-select"
                value={selectedSeason ?? 0}
                onChange={(event) => selectSeason(Number(event.target.value))}
              >
                {seasons.map((entry) => (
                  <option key={entry.season_number} value={entry.season_number}>
                    {entry.name}
                    {entry.watched_episodes != null && entry.watched_episodes > 0
                      ? ` · ${entry.watched_episodes}/${entry.episode_count} watched`
                      : ` · ${entry.episode_count} episodes`}
                  </option>
                ))}
              </select>
            </span>
          </div>
          {selectedSeason !== undefined && (
            <EpisodeList season={season} loading={seasonLoading} onSelect={playEpisode} />
          )}
        </section>
      )}
    </article>
  );
}
