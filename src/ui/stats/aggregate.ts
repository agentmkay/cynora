// Pure aggregation for the stats page: the watch-time journal plus watched
// marks in, plain numbers out. Runs when the page opens (lazy), never on app
// boot and never during playback. Every input is local; nothing here talks
// to the engine and nothing is invented: what the stores cannot know is
// simply absent from the result.

import type { WatchSessionRecord } from "../../store/watchSessions";
import type { WatchedMarkInfo } from "../../store/progress";

export type StatsPeriod = "30d" | "year" | "all";

export const PERIODS: { id: StatsPeriod; label: string }[] = [
  { id: "30d", label: "Last 30 days" },
  { id: "year", label: "This year" },
  { id: "all", label: "All time" },
];

/** Local-timezone start of the period, or null for all time. */
export function periodStartMs(period: StatsPeriod, now: number): number | null {
  if (period === "all") return null;
  if (period === "30d") return now - 30 * 24 * 60 * 60 * 1000;
  const day = new Date(now);
  return new Date(day.getFullYear(), 0, 1).getTime();
}

export interface GenreStat {
  name: string;
  hours: number;
  /** Share of genre-attributed watch time, 0..1. */
  share: number;
}

export interface WatchStats {
  /** Anything at all is known for the period (watch time or completions). */
  hasAnyData: boolean;
  /** The journal holds real watch seconds in the period. */
  hasWatchTime: boolean;
  hoursWatched: number;
  filmHours: number;
  seriesHours: number;
  /** Distinct films completed in the period. */
  filmsFinished: number;
  /** Distinct episodes completed in the period. */
  episodesFinished: number;
  /** Distinct episodes with real watch time (finished ones included). */
  episodesWatched: number;
  /** Distinct series those episodes belong to. */
  seriesTouched: number;
  genres: GenreStat[];
  longestSession: { seconds: number; title: string } | null;
  busiestDay: { timestamp: number; seconds: number } | null;
}

/** At least a minute of real watching makes an episode count as watched. */
const EPISODE_WATCH_MIN_SEC = 60;
/** A day needs at least a minute of watch time to be the busiest one. */
const DAY_MIN_SEC = 60;

function episodeKey(tmdbId: number, season: number, episode: number): string {
  return `show:${tmdbId}:${season}:${episode}`;
}

function dayKeyOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function dayKeyOfMs(ms: number): string {
  return dayKeyOf(new Date(ms));
}

function dayStartFromKey(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1).getTime();
}

export function computeWatchStats(
  sessions: WatchSessionRecord[],
  marks: WatchedMarkInfo[],
  period: StatsPeriod,
  now: number,
): WatchStats {
  const start = periodStartMs(period, now);
  const inPeriod = (ms: number) => start === null || ms >= start;

  const periodSessions = sessions.filter((session) => inPeriod(session.updatedAt));
  const periodMarks = marks.filter((mark) => inPeriod(mark.watchedAt));

  let filmSec = 0;
  let seriesSec = 0;
  const filmsDone = new Set<number>();
  const episodesDone = new Set<string>();
  const episodesTouched = new Set<string>();
  const seriesSeen = new Set<number>();
  const genreSec = new Map<string, number>();
  const daySec = new Map<string, number>();
  let longest: WatchSessionRecord | null = null;

  for (const session of periodSessions) {
    const seconds = session.watchedSec;
    if (session.type === "movie") filmSec += seconds;
    else seriesSec += seconds;

    const isEpisode =
      session.type === "show" && session.season !== undefined && session.episode !== undefined;
    if (isEpisode) {
      const key = episodeKey(session.tmdbId, session.season ?? 0, session.episode ?? 0);
      if (seconds >= EPISODE_WATCH_MIN_SEC || session.completed) {
        episodesTouched.add(key);
        seriesSeen.add(session.tmdbId);
      }
    }
    if (session.completed) {
      if (session.type === "movie") filmsDone.add(session.tmdbId);
      else if (isEpisode) episodesDone.add(episodeKey(session.tmdbId, session.season ?? 0, session.episode ?? 0));
    }
    if (seconds >= 1) {
      if (!longest || seconds > longest.watchedSec) longest = session;
      const day = dayKeyOfMs(session.updatedAt);
      daySec.set(day, (daySec.get(day) ?? 0) + seconds);
      for (const name of session.genres) {
        const clean = name.trim();
        if (!clean) continue;
        genreSec.set(clean, (genreSec.get(clean) ?? 0) + seconds);
      }
    }
  }

  for (const mark of periodMarks) {
    if (mark.type === "movie") {
      filmsDone.add(mark.tmdbId);
    } else if (mark.season !== undefined && mark.episode !== undefined) {
      episodesDone.add(episodeKey(mark.tmdbId, mark.season, mark.episode));
      episodesTouched.add(episodeKey(mark.tmdbId, mark.season, mark.episode));
      seriesSeen.add(mark.tmdbId);
    }
  }

  let totalGenreSec = 0;
  for (const seconds of genreSec.values()) totalGenreSec += seconds;
  const genres: GenreStat[] = totalGenreSec >= 1
    ? [...genreSec.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, seconds]) => ({
          name,
          hours: seconds / 3600,
          share: seconds / totalGenreSec,
        }))
    : [];

  let busiest: { key: string; seconds: number } | null = null;
  for (const [key, seconds] of daySec.entries()) {
    if (seconds < DAY_MIN_SEC) continue;
    if (!busiest || seconds > busiest.seconds) busiest = { key, seconds };
  }

  const hasWatchTime = filmSec + seriesSec >= 1;
  return {
    hasAnyData: hasWatchTime || periodMarks.length > 0,
    hasWatchTime,
    hoursWatched: (filmSec + seriesSec) / 3600,
    filmHours: filmSec / 3600,
    seriesHours: seriesSec / 3600,
    filmsFinished: filmsDone.size,
    episodesFinished: episodesDone.size,
    episodesWatched: episodesTouched.size,
    seriesTouched: seriesSeen.size,
    genres,
    longestSession:
      longest && longest.watchedSec >= 1
        ? { seconds: longest.watchedSec, title: longest.title }
        : null,
    busiestDay: busiest
      ? { timestamp: dayStartFromKey(busiest.key), seconds: busiest.seconds }
      : null,
  };
}

export interface HeatmapCell {
  date: Date;
  /** Watch minutes that day, 0 when none. */
  minutes: number;
  /** Days after today stay blank. */
  future: boolean;
}

/**
 * The trailing 12 weeks as [week][weekday] cells, weeks starting Monday,
 * ending with the current week. Day buckets are local; a cell only knows
 * what the journal recorded.
 */
export function buildHeatmap(
  sessions: WatchSessionRecord[],
  now: number,
  weeks = 12,
): HeatmapCell[][] {
  const daySec = new Map<string, number>();
  for (const session of sessions) {
    if (session.watchedSec < 1) continue;
    const key = dayKeyOfMs(session.updatedAt);
    daySec.set(key, (daySec.get(key) ?? 0) + session.watchedSec);
  }

  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  // Monday-first weekday index (getDay(): 0 = Sunday).
  const offsetToMonday = (today.getDay() + 6) % 7;
  const currentMonday = new Date(today);
  currentMonday.setDate(today.getDate() - offsetToMonday);
  const firstMonday = new Date(currentMonday);
  firstMonday.setDate(currentMonday.getDate() - (weeks - 1) * 7);

  const columns: HeatmapCell[][] = [];
  for (let week = 0; week < weeks; week += 1) {
    const column: HeatmapCell[] = [];
    for (let day = 0; day < 7; day += 1) {
      const date = new Date(
        firstMonday.getFullYear(),
        firstMonday.getMonth(),
        firstMonday.getDate() + week * 7 + day,
      );
      const future = date.getTime() > today.getTime();
      const seconds = future ? 0 : (daySec.get(dayKeyOf(date)) ?? 0);
      column.push({ date, minutes: Math.round(seconds / 60), future });
    }
    columns.push(column);
  }
  return columns;
}
