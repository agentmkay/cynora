# Cynora

**Cynora** is a clean, cinematic desktop streaming app for macOS and Windows,
running on a local Elementum engine. It has a dark, polished home screen with
poster rails, trailers, and profiles for everyone in the house. Under the hood
it finds real, high-quality sources for whatever you want to watch.

No account, no subscription, no data leaves your machine. Everything lives on
your own computer.

![Cynora home screen](screenshots/home.png)

## What it does

- **A real home screen**: rotating hero with a muted trailer preview, poster
  rails for trending and popular titles, Continue Watching, and My List.
- **Search everything**: press `/` anywhere (or the magnifier) and start
  typing; results appear as you type, films and series together.
- **Title pages that actually tell you about the film**: backdrop, cast and
  crew, ratings, seasons and episodes for series, and recommendations.
- **A proper player**: big seek bar with hover times, volume, fullscreen,
  keyboard shortcuts, and it remembers where you stopped: quit mid-film, come
  back tomorrow, and Cynora puts you right back at that minute.
- **Watch at your pace**: a speed button in the player runs from 0.5x to 2x,
  and Settings lets you set the speed every video starts at.
- **A different cut when one is silent**: some releases carry audio a Mac
  cannot decode. Cynora prefers releases that play sound, marks the silent
  ones honestly, and the Versions panel in the player switches cuts with one
  click.
- **Binge a series**: when an episode nears its end, a short countdown offers
  the next one and rolls straight into it (season rollovers included). Turn
  it off per profile in Settings > Playback.
- **Pop out and browse**: the film drops into a native picture-in-picture
  window, so you can pick what is next while it keeps playing.
- **The phone becomes the remote**: pair it from Settings > Remote over your
  own network by scanning a code, and it drives playback, volume, and
  episodes. It only ever talks to your machine, never the internet.
- **Your Cynora**: a stats page per profile: hours watched, films versus
  series, top genres, your longest single session, and a 12-week heatmap of
  it all.
- **Everyone gets their own profile**: a "Who's watching?" screen with
  hand-drawn avatars. Watchlists and watching progress stay separate per
  person.
- **Genres and Library**: browse by genre (Action, Comedy, Sci-Fi…), filter
  by kind, and keep a library of films and series you want around.
- **Pick your color**: 8 accent colors plus any custom color; the whole app
  (buttons, progress bars, the player) follows.
- **Launches like a cinema**: a popcorn splash while the engine warms up.
- **Quiet updates**: Cynora checks for new releases at most once a day and
  never installs anything without you.

![Title page](screenshots/title.png)
![The player](screenshots/player.png)
![Your Cynora stats](screenshots/stats.png)

## Download

Every release is tagged on the
[Releases](https://github.com/agentmkay/cynora/releases) page and ships two
files:

| File | For |
| --- | --- |
| `Cynora-<version>-arm64.dmg` | Mac (Apple Silicon) |
| `Cynora.Setup.<version>.exe` | Windows 64-bit |

### Mac install

1. Download the `.dmg`, open it, and drag **Cynora** into *Applications*.
2. The first time you open it, macOS may say the app "cannot be verified"
   (it isn't notarized; there is no paid Apple certificate behind it).
   **Right-click Cynora in Applications and choose Open**, then Open again.
   After that it launches like any other app.
3. On some macOS versions the block is firmer: open **System Settings →
   Privacy & Security** and click **Open Anyway** next to Cynora.

### Windows install

1. Download the `.exe` and run it.
2. Windows SmartScreen may show "Windows protected your PC" for the same
   reason. Click **More info**, then **Run anyway**.
3. Cynora appears in your Start menu like any other program.

The first launch takes a little longer: Cynora prepares its local engine and
then asks you to create your profile, a name and an avatar, and you're in.

## Keyboard shortcuts (in the player)

| Key | Does |
| --- | --- |
| `Space` | Play / pause |
| `←` / `→` | Skip 10 seconds back / forward |
| `↑` / `↓` | Volume up / down |
| `M` | Mute |
| `F` | Fullscreen |
| `Esc` | Back to the title page |

## Troubleshooting

- **"Engine offline" at launch**: quit Cynora completely (Cmd+Q / close the
  window) and open it again; the engine restarts by itself. Still stuck?
  The Settings page points at the engine data folder; removing it gives you
  a factory reset (your profiles and My List survive; they live elsewhere).
- **A title won't play**: sources for some titles are simply unavailable at
  a given moment. Try again later or pick another source/quality from the
  title page.
- **A film plays without sound**: some releases carry audio a Mac cannot
  decode. Cynora ranks releases that play sound first and tells you when a
  cut stays silent; open **Versions** in the player and pick a different
  release.
- **Update check says "up to date" forever?**: the repository is private;
  releases are public to invited users only. If you were invited, add a
  GitHub token in Settings → Updates and checks will work.

## Releases

Each version is tagged (`v0.4.3`, `v0.4.2`, …) and both the Mac and Windows
files are attached to its release page. Cynora tells you when a newer one is
out; you always install it yourself.

---

Developer documentation: [DEVELOPER.md](DEVELOPER.md).
