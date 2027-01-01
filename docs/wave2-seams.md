# Wave 2 seams - what is stubbed where

Wave 1 built the spine. Every wave-2 area has a defined landing point below;
nothing needs to be re-architected, only filled in.

## Player (video playback)

- Route: `/player/:type/:id` renders `StubPage` (src/ui/App.tsx).
- Typed client ready: `createPlayback`, `getPlayback`, `deletePlayback`,
  `reportPlaybackProgress`, `listMovieStreams`, `listEpisodeStreams`
  (src/api/endpoints.ts), session types in src/api/types.ts.
- Flow the client already encodes: POST /playback with a `Stream.uri` (opaque,
  send as-is) -> poll GET /playback/{id} (keepalive: session dies after 60 s
  without a GET or progress POST) -> `state: ready` carries an absolute signed
  `stream_url` -> use it verbatim in the player; signed links expire and 403.
- Playback protocol rules the player must honor: only ONE API session at a
  time (a new one stops the old); progress POST doubles as resume point and
  tracker scrobble; questions (resume/delete-file dialogs) go through
  `/ui/events` with a `client_id` (see PlaybackRequest.client_id).

## Movie / show detail pages

- Clicking any poster or search result lands on `/title/:type/:id`
  (src/ui/pages/TitlePage.tsx): a seam preview that already fetches
  `getMovie` / `getShow` and shows poster, backdrop hero, meta line, genres,
  tagline, overview and a Play button. Cast/crew/seasons/streams UI is wave 2;
  the data is already typed (`MovieDetails`, `ShowDetails`, `Season`,
  `Episode`, `Person`, `PersonCredits` in src/api/types.ts).

## Library

- Sidebar Library -> `/library` (src/ui/pages/LibraryPage.tsx): real
  `listLibraryMovies` fetch; shows items if any, else an empty state.
- Add/remove client functions ready: `addToLibrary`, `removeFromLibrary`
  (POST/DELETE `/library/{media}/{tmdb_id}`; 409 `already_in_library` comes
  from the media-center library the engine links to, not Elementum's own).
- Wave 2: management UI (add buttons, states/filters via `listLibraryFilters`,
  shows tab). Note: the first `/library/{media}/filters` call for a language
  can take about a minute for a large library (TMDB backfill, per spec).

## Continue watching + watched state

- `MediaItem.progress` (0..1 resume fraction) and `MediaItem.watched` already
  arrive in every catalog/search item - the data for a continue-watching row
  is in the existing responses.
- Quirk: POST/DELETE `/watched/{kind}` returned 409
  `tracker_not_authorized` on the test engine and the local watched field did
  NOT change (observed on v0.1.123, standalone, no tracker linked). Wave 2
  must decide: link a tracker (Trakt device flow via `/tracker/authorize`),
  or verify local watched behavior against a tracker-connected engine.

## Profiles / accounts

- Route `/profile` renders `StubPage` (src/ui/App.tsx). No profile model
  exists anywhere yet - wave 2 owns local accounts (Electron-side store) and
  the profile switcher UI.

## Search page

- Wave 1 ships the debounced top-bar dropdown (src/ui/components/SearchBox.tsx)
  with keyboard navigation; the sidebar Search button focuses it
  (`cynora:focus-search` window event). A full search results page is wave 2;
  reuse `searchMovies` + `searchShows` (one media type per call - engine rule).

## Windows build / packaging

- Not started, by design. Electron 45 + esbuild + vite are already
  cross-platform; `build/icon.icns` is in place for macOS packaging; grab the
  matching icon from `/Users/mkay/.capy/work/cynora-brand/` (icon.svg master,
  icon-1024.png raster, Cynora.icns, AppIcon.iconset) for the Windows icon.
- electron-builder is not installed yet; `productName: "Cynora"` is already
  set in package.json.

## App icon / branding

- `build/icon.icns` is the approved popcorn-box v3 icon (copied from the brand
  folder; the brand folder is the source of truth - do not regenerate).
- All user-visible branding reads `src/ui/theme/theme.ts`. A rename is a
  one-line change to `BRAND.name` (window title, sidebar, boot screens).
- package.json `name` (cynora-app) and the flx-app folder path are internal
  and intentionally untouched.

## Known hardening items (not blocked, just deferred)

- No CSP meta yet in the renderer (dev-focused wave 1); wave 2 should add one
  that allows TMDB images + the engine origin.
- Vite dev server is pinned to 127.0.0.1 (it would otherwise bind IPv6 ::1
  only and Electron/curl IPv4 would miss it).
- Engine sidecar keeps the parent-watcher ON when spawned by the app (engine
  exits if the app dies); the dev script keeps it on too. There is a
  `-disableParentProcessWatcher` flag if a daemon mode is ever wanted.
