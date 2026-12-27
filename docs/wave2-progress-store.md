# Resume-point store (`src/store/progress.ts`)

App-side playback positions. The engine's `/watched/*` and tracker scrobbles
409 without a linked tracker (`tracker_not_authorized`), so Cynora owns resume
data itself. The player writes here; **the wave-2 profiles agent reads this
module for the Continue Watching row.** No other storage is involved: entries
live in `localStorage` under the single key `cynora.progress.v1` (one JSON map,
written atomically on every save), so the store works identically in Electron
and in a plain-browser preview.

## Reading it (Continue Watching)

```ts
import { listResumePoints, isResumable } from "../../store/progress";

const row = listResumePoints({ resumableOnly: true }); // newest watch first
// Each entry already carries title/poster/subtitle - no extra fetch needed:
//   { title: "Dune", subtitle: "", poster: "https://image.tmdb.org/.../w342/...",
//     positionSec: 763, durationSec: 9671, ... }
```

`resumableOnly` drops cold starts (first 30s) and effectively finished items
(last 5%). Without the option you get every entry, newest first - useful for a
"recently watched" list or clearing stale entries.

## Key format

- Movies: `movie:{tmdbId}` - e.g. `movie:603`.
- Show episodes: `show:{tmdbId}:{season}:{episode}` - e.g. `show:90228:1:3`.

Keys are per-episode on purpose: a show remembers which episode was last
played. `type` in entries is `"movie" | "show"` (matching the routes and TMDB
kind, not the engine's playback `type`).

## Entry shape

```ts
interface ResumePoint {
  type: "movie" | "show";
  tmdbId: number;
  season?: number;   // show entries only
  episode?: number;  // show entries only
  positionSec: number; // playback position
  durationSec: number; // full duration, 0 when unknown
  updatedAt: number;   // epoch ms of the last write
  streamLabel: string; // e.g. "1080p Blu-Ray H.264" (resolution/rip/codec)
  title: string;       // movie title, or show title for episodes
  subtitle: string;    // "S1:E3 · Pilot" for episodes, "" for movies
  poster: string | null; // poster URL copied from the details response
}
```

## Full API

| Function | Purpose |
| --- | --- |
| `saveResumePoint(input): ResumePoint` | Upsert (player writes every ~5s + on pause/seek/exit). |
| `getResumePoint(ref): ResumePoint \| null` | One entry by `{type, tmdbId, season?, episode?}`. |
| `clearResumePoint(ref)` | Remove one entry (the player clears it when playback ends). |
| `listResumePoints({resumableOnly}?): ResumePoint[]` | All entries, `updatedAt` desc. |
| `latestShowResumePoint(showTmdbId): ResumePoint \| null` | Newest episode entry of one show - "Resume S1:E3". |
| `isResumable(point): boolean` | `positionSec > 30` and `< 95%` of duration. |
| `progressKey(ref): string` | Key format, if you need to match entries manually. |

Constants: `RESUME_MIN_SEC = 30`, `RESUME_COMPLETE_FRACTION = 0.95`.

## Rules the player already implements (keep these true)

- Writing is best-effort: quota/private-mode failures are swallowed, never
  thrown - safe to call from any handler.
- On playback `ended` the entry is cleared, so finished items leave the row.
- `updatedAt` is the row's sort key; entries are upserted, never appended.
