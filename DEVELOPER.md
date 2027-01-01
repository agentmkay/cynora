# DEVELOPER.md

How Cynora is built, how to run it, and the quirks worth knowing before you
touch anything. The user-facing README lives at [README.md](README.md).

## Stack

- **Electron** (main: `src/main/`, preload bridge: `src/main/preload.ts`)
- **React 19 + TypeScript (strict)** renderer, built by **Vite**, routed with
  react-router (`HashRouter`)
- **Elementum engine sidecar**: the real media work (providers, torrents,
  catalog, resume) lives in a Go daemon we never modify or rebuild; we spawn
  it and talk HTTP. The binary comes from the `plugin.video.elementum`
  release zips (`scripts/get-engine.sh`), ~40 MB per platform, gitignored.
- One CSS file (`src/renderer/index.css`) + `src/ui/player/player.css`. No
  CSS framework. Icons: lucide-react. Zero runtime dependencies beyond those.

## Repository layout

```
src/
  main/        Electron main process: window, engine lifecycle, IPC, update
               checker, phone remote server, app-settings/profiles
               persistence (userData JSON)
  engine/      EngineManager: spawn/connect, health polling, port fallback
  api/         Typed client for the engine's JSON API
               client.ts (transport), endpoints.ts (routes), types.ts,
               openapi.snapshot.yaml (committed spec snapshot)
  store/       profiles (local accounts), progress/resume + watched,
               watch-session journal, appSettings (accent/theme, playback)
  ui/          App shell, components, pages, player, phone remote, stats
  renderer/    Vite entry, global stylesheet, asset pipeline
engine/        engine/bin (gitignored binary), engine/data (dev engine data)
build/         macOS icon (icns from the approved brand set)
scripts/       get-engine.sh, dev-engine.sh, build-main.mjs
docs/          wave2-seams.md (integration seams), wave2-progress-store.md
screenshots/   README screenshots (real app captures)
.github/       release.yml: tag push -> macOS dmg + Windows NSIS artifacts
```

## Architecture

### Engine lifecycle (`src/engine/EngineManager.ts`)

- **Spawn mode** (packaged, and dev without `CYNORA_ENGINE_URL`): start the
  sidecar with the wave-1 flag set (`-configPath -localHost -localPort
  -profilePath -tempPath -torrentsPath -libraryPath -downloadsPath
  -logPath`), detached into its own process group, poll `GET /api/system/info`
  until ready, reap the whole group on quit.
- **Connect mode** (dev against `CYNORA_ENGINE_URL`): poll the same health
  endpoint; the app never starts or stops that engine.
- Ports: installed apps use Elementum's production 65220; dev/test uses
  **62220** (and every other port in this repo is an explicit test port).
  First-run settings are minted by `src/main/engineSetup.ts` on an empty data
  dir: the binary writes its own `settings.json`, then we pin
  `providers_source = 1` and `greeting_enabled = false`. If the dance fails
  the engine falls back to its own defaults.
- Status (state, origin, version, mode) flows main → renderer as
  `cynora:engine-status` events; `EngineGate` renders the splash/offline
  panel from it.

### Typed API client (`src/api/`)

- `client.ts` is the transport: engine origin resolution (preload → `?engine=`
  → localStorage → default), timeouts, `ApiError`/`ApiTimeoutError`.
- `endpoints.ts` wraps every documented route; `types.ts` is hand-written
  against the committed `openapi.snapshot.yaml`. When the engine changes,
  re-diff `/api/openapi.yaml` (served live while the engine runs; Swagger at
  `/api/docs`) and update both.
- Known client-side guard: `dedupePage()` drops repeated titles the engine's
  `by_genre` handler can emit on one page.

### Progress and profiles (`src/store/`)

- **Profiles** are phase-1 local accounts: a versioned JSON snapshot in
  Electron `userData/profiles.json` (IPC; localStorage fallback for a plain
  browser preview). Types/validation live in `profilesTypes.ts`, shared by
  main and renderer. The first created profile becomes active immediately;
  deleting down to zero re-gates to onboarding.
- **Progress** (`progress.ts`, contract in `progressContract.ts`): resume
  points and watched marks per profile. Watched is *derived*: a session has
  to reach ~95% (`RESUME_COMPLETE_FRACTION`) or run to the end. The engine's
  own `/watched` endpoints are only used when a tracker is linked
  (tracker-less engines 409); the app-side store compensates.
- The player reports to the engine every 20 s (keepalive + scrobble) and
  mirrors into the local store every 5 s and on exit.

### The 0.4.x feature layer (pop-out, binge, remote, stats, versions)

- **One player surface** (`PlayerHost`, `playerSession`): exactly one
  `<video>` element per app; `/player` routes render into it, which is what
  lets the pop-out work without a second player.
- **Pop-out player**: native picture-in-picture via
  `requestPictureInPicture`; you browse while the film plays and the pop-out
  survives episode changes and start-over. Hotkeys stay quiet while popped
  (`poppedRef` in the player's key handler). Edge: if the engine dies while
  popped out, the native window holds its last frame until the app quits.
- **Binge**: when an episode nears its end, `PlayerPage` shows a countdown
  card (Play now / Cancel) and starts the next episode on its own, including
  season rollover (S1:E6 -> S2:E1). The countdown waits for versions-panel
  choices and engine dialogs instead of fighting them. The per-profile
  auto-play switch lives in Settings > Playback.
- **Watch speed**: the player's speed button cycles 0.5x-2x on the current
  video; the speed every new playback starts at is an app setting
  (`PLAYBACK_RATES` in `src/store/appSettings.tsx`), edited in Settings >
  Playback.
- **Phone remote** (`src/main/remoteServer.ts`, `src/ui/remote/`): a tiny
  HTTP server bound to the Mac's LAN address only, started and stopped from
  Settings > Remote. A one-time token in the URL path gates every route
  (anything else 404s); the token rotates each time pairing turns on, and
  turning pairing off disconnects every phone. The phone page (QR from
  `src/ui/remote/qr.ts`, zero dependencies) drives play/pause, seek,
  volume, mute, fullscreen and episodes; state updates are event-pushed to
  the page (`remoteBus`).
- **Your Cynora** (`src/ui/stats/`, `src/store/watchSessions.ts`): the
  per-profile watch-time journal (localStorage `cynora.sessions.v1`, one
  record per player visit, bounded at 4000 records). The player journal hook
  counts only seconds the video actually advanced while playing, and the
  stats page (hours, films versus series, top genres, longest session,
  busiest day, 12-week heatmap) derives everything from that journal plus
  the progress store. No engine calls for stats.
- **Audio-aware version picking** (`src/ui/player/audioCompat.ts`): releases
  are ranked to prefer audio the player can decode; incompatible codecs such
  as DDP5.1, E-AC-3, AC-3, DTS or TrueHD are spotted from the release name
  when the engine reports no audio field. The Versions panel labels each
  release "plays sound" or "silent on Mac" and switches releases in one
  click; the player shows an honest banner instead of pretending a silent
  cut works.
- **Floating top bar** (`TopBar.tsx`): transparent over the hero so the
  trailer shows through; a soft dark scrim fades in as the page scrolls (and
  on pages without a hero) so the controls stay readable, and the search
  dropdown sits above it.

### Update checker (`src/main/updateChecker.ts`)

Daily silent check against GitHub releases (`UPDATE_REPO`); private repo →
unauthenticated 404 = "up to date"; an optional token in Settings → Updates
enables real checks for invited users. Never auto-installs; shows a panel
notice with a link to the release.

### Release CI (`.github/workflows/release.yml`)

Tag push builds both artifacts in one run: macOS dmg (`npm run dist`) and
Windows NSIS (`npm run dist:win`), with `get-engine.ps1` fetching the engine
binary on the runner. Private-repo macOS runners bill 10x the free minutes, so
one release ≈ 650 multiplier-min of the 2000/mo allowance.

## Local development

```bash
# once per clone: fetch the engine binary (~40 MB, gitignored)
npm run engine:get

# terminal 1: the engine standalone on 62220 (creates engine/data)
npm run engine:dev

# terminal 2: the app in dev mode, connecting to that engine
CYNORA_ENGINE_URL=http://127.0.0.1:62220 npm run dev
```

- Without `CYNORA_ENGINE_URL` the dev app spawns its own engine from
  `engine/bin/elementum` on `CYNORA_ENGINE_PORT` (default 62220) with data in
  `engine/data`, and stops it on quit.
- Dev-mode profiles are kept out of the packaged app's data: userData is
  `~/Library/Application Support/Cynora-Dev` unless overridden.

### Test-stack conventions (multi-instance verification)

- Assign ports explicitly per thread/agent; two engines on one port just
  409 each other, and ports >65535 make the engine panic (exit code 0).
- Electron user data dirs must be exclusive per instance: set
  `CYNORA_USER_DATA=Cynora-<name>` (dev and packaged both honour it).
- Engine data can be isolated with `CYNORA_ENGINE_DATA` and a fresh dir;
  the dir needs its subdirs (profile, temp, torrents, library, downloads)
  or the engine refuses to start.
- Screenshot tours: `CYNORA_CAPTURE_DIR=/tmp/shots CYNORA_CAPTURE_COUNT=2
  npx electron .` walks `src/ui/captureTour.tsx` and quits by itself.
- Real-window captures: `screencapture -x -l <windowID>` (window id via
  CGWindowList; Electron helper windows share the process name, pick the
  one wider than 800 px).

## Build & package

```bash
npm run build     # typecheck + esbuild main/preload + vite renderer
npm run dist      # macOS: release/Cynora-<ver>-arm64.dmg + mac-arm64/Cynora.app
npm run dist:win  # Windows (run on Windows): NSIS installer
```

**`dist` does not rebuild the main process**: always run `npm run build`
after touching `src/main` or `src/engine`, or the bundle ships stale code.

Packaging notes:

- The engine binary rides as an extraResource
  (`Contents/Resources/engine/elementum`); engine data lives in userData
  (`~/Library/Application Support/Cynora/engine`), never in the bundle.
- The renderer loads from `file://` (`base: "./"`); the hero trailer needs
  `main.ts`'s embedder header shim on bare YouTube embed requests (below).
- The app icon is `build/icon.icns` (approved brand set; master SVG in
  `~/.capy/work/cynora-brand/`).

## Known quirks (upstream, do not "fix" blind)

- **`GET /` panics the engine** (`xbmc/addons.go` upstream): the app never
  calls the bare root endpoint.
- **`/watched/*` 409s without a linked tracker** and tracker-less engines
  omit watched/resume on episodes; the app-side progress store compensates.
- **`by_genre` can repeat one title on a page**: `dedupePage()` in
  `endpoints.ts` guards every grid.
- **`file://` + YouTube embeds → Error 153** (no Referer): `main.ts` names
  the app as embedder on bare embed-frame requests; the player's own
  requests carry their referrer and are left untouched.
- **`/subtitles` is not part of the JSON API**: Elementum has an
  OpenSubtitles client inside, but it is reachable only through Kodi addon
  actions (the bare `/subtitles` route executes them and answers an empty
  200; results go to the engine's internal player, never as API data) and
  the internal WASM-mpv web player at `/web/`. Cynora's renderer cannot use
  it; the player's `<video>` element has no subtitle track of its own. If
  subtitles ever ship here, they need either an upstream JSON-API route or
  a client-side SRT/VTT fetcher + `addTextTrack`.
- **Ports above 65535** make the engine accept the flag and then panic
  (exit 0), always validate before pass-through.
- **`POST /playback` is one session at a time**; a new POST stops the old
  one. `choosing_file` answers with a *new* session id the client must
  adopt (`usePlayback.ts` handles this).
- **Engine dialogs outside the player** are answered by the app shell
  (`ShellUiEvents.tsx`) with the player's auto-answer policy; first answer
  wins, so a live player always beats the shell.
