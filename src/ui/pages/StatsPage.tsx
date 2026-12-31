// /stats renders "Your Cynora", the per-profile watch stats page.
//
// Every number comes from the local stores only: the watch-time journal,
// the watched marks and the resume points. Aggregation runs when the page
// opens, nothing here calls the engine, and what the stores cannot know is
// left out rather than guessed. Charts are plain CSS, colored through the
// theme's accent variables like the rest of the app.

import { useEffect, useMemo, useState } from "react";
import { listWatchedMarks, subscribe as subscribeProgress } from "../../store/progress";
import {
  listWatchSessions,
  subscribe as subscribeSessions,
} from "../../store/watchSessions";
import { useProfiles } from "../../store/profiles";
import {
  PERIODS,
  buildHeatmap,
  computeWatchStats,
  type HeatmapCell,
  type StatsPeriod,
  type WatchStats,
} from "../stats/aggregate";

const PERIOD_KEY_PREFIX = "cynora.stats.period.";

/** Remembered per profile, like every other per-profile choice. */
function readStoredPeriod(profileId: string): StatsPeriod {
  try {
    const raw = localStorage.getItem(PERIOD_KEY_PREFIX + profileId);
    return raw === "year" || raw === "all" ? raw : "30d";
  } catch {
    return "30d";
  }
}

function storePeriod(profileId: string, period: StatsPeriod): void {
  try {
    localStorage.setItem(PERIOD_KEY_PREFIX + profileId, period);
  } catch {
    // Best effort only.
  }
}

function formatHours(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 10) return `${(Math.round(hours * 10) / 10).toLocaleString("en-GB")} h`;
  return `${Math.round(hours).toLocaleString("en-GB")} h`;
}

function formatSpan(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours} h ${minutes} min`;
  if (hours > 0) return `${hours} h`;
  return `${minutes} min`;
}

function heatLevel(minutes: number): string {
  if (minutes < 15) return "l1";
  if (minutes < 45) return "l2";
  if (minutes < 90) return "l3";
  return "l4";
}

function finishedSub(stats: WatchStats): string {
  if (stats.filmsFinished + stats.episodesFinished === 0) {
    return "Nothing finished in this period yet";
  }
  const parts: string[] = [];
  if (stats.filmsFinished > 0) {
    parts.push(`${stats.filmsFinished} ${stats.filmsFinished === 1 ? "film" : "films"}`);
  }
  if (stats.episodesFinished > 0) {
    parts.push(`${stats.episodesFinished} ${stats.episodesFinished === 1 ? "episode" : "episodes"}`);
  }
  return `${parts.join(" and ")} watched to the end`;
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Heatmap({ weeks }: { weeks: HeatmapCell[][] }) {
  return (
    <div className="stats-heatmap">
      <div className="stats-heatmap-days" aria-hidden>
        {WEEKDAY_LABELS.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <div
        className="stats-heatmap-grid"
        role="img"
        aria-label="Watch time per day over the last 12 weeks"
      >
        {weeks.flatMap((week, weekIndex) =>
          week.map((cell, dayIndex) => {
            const level = cell.minutes > 0 ? heatLevel(cell.minutes) : "";
            const classes = ["stats-heat-cell"];
            if (level) classes.push(level);
            if (cell.future) classes.push("future");
            return (
              <span
                key={`${weekIndex}-${dayIndex}`}
                className={classes.join(" ")}
                title={
                  cell.future || cell.minutes === 0
                    ? undefined
                    : `${formatSpan(cell.minutes * 60)}, ${cell.date.toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                      })}`
                }
              />
            );
          }),
        )}
      </div>
    </div>
  );
}

export function StatsPage() {
  const { activeProfile } = useProfiles();
  const profileId = activeProfile?.id ?? null;

  const [period, setPeriod] = useState<StatsPeriod>(() =>
    profileId ? readStoredPeriod(profileId) : "30d",
  );
  // A profile switch brings that profile's own remembered period back.
  useEffect(() => {
    if (profileId) setPeriod(readStoredPeriod(profileId));
  }, [profileId]);

  const [dataTick, setDataTick] = useState(0);
  useEffect(() => subscribeSessions(() => setDataTick((tick) => tick + 1)), []);
  useEffect(() => subscribeProgress(() => setDataTick((tick) => tick + 1)), []);

  const [now, setNow] = useState(() => Date.now());

  const sessions = useMemo(
    () => (profileId ? listWatchSessions(profileId) : []),
    [profileId, dataTick],
  );
  const marks = useMemo(
    () => (profileId ? listWatchedMarks(profileId) : []),
    [profileId, dataTick],
  );

  const stats = useMemo(
    () => computeWatchStats(sessions, marks, period, now),
    [sessions, marks, period, now],
  );
  const heatmap = useMemo(() => buildHeatmap(sessions, now), [sessions, now]);

  const choosePeriod = (next: StatsPeriod) => {
    setPeriod(next);
    setNow(Date.now());
    if (profileId) storePeriod(profileId, next);
  };

  if (!activeProfile) return null;

  const allTimeEmpty = sessions.length === 0 && marks.length === 0;
  const filmPart = stats.filmHours;
  const seriesPart = stats.seriesHours;

  return (
    <div className="library-page stats-page">
      <div className="library-head">
        <h2 className="section-title">Your Cynora</h2>
        <div className="tabbar" role="tablist" aria-label="Stats period">
          {PERIODS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={period === id}
              className={`tab-btn${period === id ? " active" : ""}`}
              onClick={() => choosePeriod(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {allTimeEmpty ? (
        <div className="empty">
          <h2 className="empty-title">Nothing watched yet</h2>
          <p className="empty-copy">
            Play a film or an episode and this page fills in: hours watched, finished
            titles, genres and the shape of your weeks.
          </p>
        </div>
      ) : (
        <>
          <div className="stats-grid">
            <article className="stat-card">
              <h3 className="stat-label">Hours watched</h3>
              {stats.hasWatchTime ? (
                <>
                  <div className="stat-value">{formatHours(stats.hoursWatched)}</div>
                  <div
                    className="stat-split"
                    role="img"
                    aria-label={`Films ${formatHours(stats.filmHours)}, series ${formatHours(stats.seriesHours)}`}
                  >
                    <span className="stat-split-films" style={{ flexGrow: filmPart }} />
                    <span className="stat-split-series" style={{ flexGrow: seriesPart }} />
                  </div>
                  <div className="stat-legend">
                    <span>
                      <span className="legend-dot legend-films" aria-hidden /> Films{" "}
                      {formatHours(stats.filmHours)}
                    </span>
                    <span>
                      <span className="legend-dot legend-series" aria-hidden /> Series{" "}
                      {formatHours(stats.seriesHours)}
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <div className="stat-value stat-value-muted">Not recorded</div>
                  <div className="stat-sub">
                    Watch time is counted from plays made on this version of Cynora.
                  </div>
                </>
              )}
            </article>

            <article className="stat-card">
              <h3 className="stat-label">Titles finished</h3>
              <div className="stat-value">
                {(stats.filmsFinished + stats.episodesFinished).toLocaleString("en-GB")}
              </div>
              <div className="stat-sub">{finishedSub(stats)}</div>
            </article>

            <article className="stat-card">
              <h3 className="stat-label">Episodes watched</h3>
              <div className="stat-value">{stats.episodesWatched.toLocaleString("en-GB")}</div>
              <div className="stat-sub">
                {stats.episodesWatched > 0
                  ? `across ${stats.seriesTouched} series`
                  : "No episodes in this period yet"}
              </div>
            </article>

            <article className="stat-card">
              <h3 className="stat-label">Longest single session</h3>
              {stats.longestSession ? (
                <>
                  <div className="stat-value">{formatSpan(stats.longestSession.seconds)}</div>
                  <div className="stat-sub">{stats.longestSession.title || "One sitting"}</div>
                </>
              ) : (
                <>
                  <div className="stat-value stat-value-muted">None yet</div>
                  <div className="stat-sub">No session in this period.</div>
                </>
              )}
            </article>

            <article className="stat-card">
              <h3 className="stat-label">Busiest day</h3>
              {stats.busiestDay ? (
                <>
                  <div className="stat-value">{formatSpan(stats.busiestDay.seconds)}</div>
                  <div className="stat-sub">
                    {new Date(stats.busiestDay.timestamp).toLocaleDateString("en-GB", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="stat-value stat-value-muted">None yet</div>
                  <div className="stat-sub">No watch time in this period.</div>
                </>
              )}
            </article>
          </div>

          {stats.genres.length > 0 ? (
            <section className="stats-panel">
              <h3 className="stats-panel-title">Top genres</h3>
              <div className="stats-genres">
                {stats.genres.map((genre) => (
                  <div key={genre.name} className="stats-genre-row">
                    <span className="stats-genre-name">{genre.name}</span>
                    <span className="stats-genre-track">
                      <span
                        className="stats-genre-bar"
                        style={{ width: `${Math.max(4, Math.round(genre.share * 100))}%` }}
                      />
                    </span>
                    <span className="stats-genre-hours">{formatHours(genre.hours)}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="stats-panel">
            <h3 className="stats-panel-title">Last 12 weeks</h3>
            <Heatmap weeks={heatmap} />
            <div className="stats-heatmap-key" aria-hidden>
              <span>Less</span>
              <span className="stats-heat-cell" />
              <span className="stats-heat-cell l1" />
              <span className="stats-heat-cell l2" />
              <span className="stats-heat-cell l3" />
              <span className="stats-heat-cell l4" />
              <span>More</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
