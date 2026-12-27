# Cynora

A Netflix-style desktop streaming app for macOS and Windows, running on a local
[Elementum](https://github.com/elgatito/elementum) engine. Wave 1 ships the
spine: Electron + React + TypeScript shell, the engine sidecar manager, a typed
client for the engine's JSON API, and a live catalog + search UI.

The final product name lives in **one file**: `src/ui/theme/theme.ts`
(`BRAND.name`). Window title, sidebar wordmark and boot screens all read it.

## Quick start

```bash
# 1. Engine binary (once per clone; ~40 MB, gitignored)
npm run engine:get

# 2. Start the engine standalone on the test port 62220 (foreground)
npm run engine:dev

# 3. In a second terminal: app in dev mode, connecting to that engine
CYNORA_ENGINE_URL=http://127.0.0.1:62220 npm run dev
```

Without `CYNORA_ENGINE_URL`, the app spawns its own engine from
`engine/bin/elementum` (same data dir) and stops it on quit.

Production would use Elementum's default port 65220; wave 1 pins **62220** as
the test port everywhere (`src/engine/EngineManager.ts`, `src/api/client.ts`).
Installed apps (`npm run dist`) use 65220 so a dev engine and the real app can
run side by side.

## Packaging (installed app)

```bash
npm run build     # typecheck + main/preload + renderer (must be clean)
npm run dist      # macOS: release/Cynora.dmg + release/mac-arm64/Cynora.app
npm run dist:win  # Windows: release/Cynora Setup <version>.exe (NSIS)
```

- The renderer loads from `file://` (production build, `base: "./"`); no dev
  server is ever needed.
- The engine binary is bundled inside the app as an extraResource
  (`Contents/Resources/engine/elementum`) and spawns itself on launch
  (`EngineManager` spawn mode; `process.resourcesPath` resolution with a dev
  fallback). No terminal ever appears.
- Engine data lives in the user data dir (`~/Library/Application
  Support/Cynora/engine`), never inside the app bundle.
- First run: `src/main/engineSetup.ts` lets the bundled binary mint its own
  `settings.json` in a staging dir, then pins `providers_source = 1`
  ("Search torrents with": Built-in search, since Cynora never has Kodi
  attached) and `greeting_enabled = false`. If the dance fails, the engine
  falls back to its own defaults.
- Engine dialogs outside the player are answered by the app shell
  (`src/ui/components/ShellUiEvents.tsx`) with the player's auto-answer
  policy; the first answer wins, so a live player always beats it.
- Windows from source: see `BUILD-WINDOWS.md` (written for mkay, zero dev
  experience).

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite (renderer) + Electron, dev mode |
| `npm run dev:renderer` | Vite only, at `http://127.0.0.1:5173` |
| `npm run typecheck` | Strict TypeScript across main + renderer |
| `npm run build` | Typecheck, bundle main/preload with esbuild, build renderer |
| `npm start` | Run the packaged-file build (`npm run build` first) |
| `npm run dist` | Package the macOS app + DMG into `release/` (electron-builder) |
| `npm run dist:win` | Package the Windows installer into `release/` (run on Windows) |
| `npm run engine:get` | Download the Elementum binary into `engine/bin/` (macOS) |
| `npm run engine:get:win` | Download the Elementum binary into `engine\bin\` (Windows) |
| `npm run engine:dev` | Run the engine standalone on the test port |

## Environment variables

| Variable | Effect |
| --- | --- |
| `CYNORA_ENGINE_URL` | Connect to a running engine instead of spawning one |
| `CYNORA_ENGINE_PORT` | Port for the spawned engine (default 62220) |
| `CYNORA_ENGINE_BIN` | Alternative engine binary path |
| `CYNORA_ENGINE_DATA` | Alternative engine data dir |
| `CYNORA_CAPTURE_DIR` | Dev screenshots: capture the UI and quit (see below) |

Screenshot choreography for verification runs:

```bash
CYNORA_CAPTURE_DIR=/tmp/shots CYNORA_CAPTURE_COUNT=2 \
VITE_DEV_SERVER_URL=http://127.0.0.1:5173 \
CYNORA_ENGINE_URL=http://127.0.0.1:62220 \
npx electron .
```

writes `/tmp/shots/home.png` (poster grid) and `/tmp/shots/search.png`
(search dropdown with live results), then quits.

## Layout

```
src/
  main/        Electron main process + preload (window, engine lifecycle, IPC)
  engine/      EngineManager: spawn/connect + /system/info health checks
  api/         Typed client for the Elementum JSON API
               types.ts (hand-written vs openapi.snapshot.yaml), client.ts,
               endpoints.ts; spec snapshot committed for wave 2
  ui/
    theme/     THE branding file (name + palette)
    components/ Sidebar, TopBar, SearchBox, PosterCard, CatalogSection,
               StatusPill, EngineGate, StubPage
    pages/     HomePage, LibraryPage, SettingsPage, TitlePage (seam preview)
  renderer/    Vite entry, stylesheet, asset pipeline
engine/        engine/bin (gitignored binary), engine/data (settings, db, logs)
build/         macOS app icon (icon.icns from the approved brand set)
scripts/       get-engine.sh, dev-engine.sh, build-main.mjs, samples/
docs/          wave2-seams.md: what is stubbed where
```

## Engine notes

- The engine is **never modified or rebuilt here** - Cynora only spawns and
  talks to it. Binary source: `plugin.video.elementum` release zips
  (`resources/bin/<platform>/elementum`); see `scripts/get-engine.sh`.
- Full flags: `./engine/bin/elementum -help`. Wave-1 spawn flags mirror what
  elementum-docker passes (`-configPath -localHost -localPort -profilePath
  -tempPath -torrentsPath -libraryPath -downloadsPath -logPath`).
- Engine logs: `engine/data/elementum.log` (+ `elementum-stdout.log` when
  spawned by the app). API reference while the engine runs:
  `http://127.0.0.1:62220/api/docs` (Swagger) and `/api/openapi.yaml`.
- Gotchas live in `docs/wave2-seams.md` and the wave-1 report; the headline
  ones: ports above 65535 panic (exit code 0), `/watched/*` 409s without a
  linked tracker, `/movies/{id}/streams` is documented as blocking for up to
  a minute.

## Wave 2

See `docs/wave2-seams.md` for the exact stub map: player, movie/show detail
pages, library management, profiles, continue-watching, Windows packaging.
