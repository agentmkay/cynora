import { BRAND } from "../ui/theme/theme";

/**
 * The page a paired phone sees. Served straight from the app: one HTML
 * string, hand-drawn SVG icons, no external files, fonts or scripts. State
 * arrives over the event stream; taps go back as command posts, so the
 * phone is always a passenger of the player on the big screen.
 */
export function renderRemotePage(accent: string | undefined): string {
  const accentColor = accent && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : "#e0a63d";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<title>${BRAND.name} Remote</title>
<style>
  :root {
    --accent: ${accentColor};
    --bg: #07080a;
    --card: #14161b;
    --text: #f4f4f6;
    --dim: #9ba1ac;
    --faint: #5d626d;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { margin: 0; min-height: 100%; }
  body {
    background: var(--bg);
    color: var(--text);
    font: 16px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: flex;
    justify-content: center;
    padding: max(12px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom));
  }
  .wrap { width: 100%; max-width: 430px; display: flex; flex-direction: column; gap: 14px; }
  .brand {
    text-align: center;
    letter-spacing: 0.35em;
    font-size: 11px;
    font-weight: 700;
    color: var(--faint);
    text-transform: uppercase;
    padding-top: 4px;
  }
  .card {
    background: var(--card);
    border: 1px solid rgba(255, 255, 255, 0.07);
    border-radius: 16px;
    padding: 16px 18px;
  }
  .title { font-size: 18px; font-weight: 700; }
  .subtitle { margin-top: 3px; color: var(--dim); font-size: 13.5px; }
  .note { margin-top: 6px; color: var(--accent); font-size: 13px; min-height: 18px; }
  .bar { position: relative; height: 30px; display: flex; align-items: center; cursor: pointer; }
  .bar .track {
    position: absolute; left: 0; right: 0; height: 6px; border-radius: 3px;
    background: rgba(255, 255, 255, 0.09); overflow: hidden;
  }
  .bar .buffered, .bar .fill { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; }
  .bar .buffered { background: rgba(255, 255, 255, 0.16); width: 0%; }
  .bar .fill { background: var(--accent); width: 0%; }
  .times { display: flex; justify-content: space-between; color: var(--faint); font-size: 12px; margin-top: 2px; }
  .pad { display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; align-items: center; }
  button {
    -webkit-appearance: none; appearance: none;
    border: 1px solid rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.05);
    color: var(--dim);
    border-radius: 999px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    font: inherit; font-size: 11px;
    padding: 0;
  }
  button svg { width: 26px; height: 26px; stroke: currentColor; fill: none; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  button:active { background: rgba(255, 255, 255, 0.12); }
  button:disabled { opacity: 0.35; }
  .wide { height: 62px; }
  .play {
    grid-column: 2 / 6;
    height: 92px;
    background: var(--accent);
    border-color: var(--accent);
    color: #14161b;
  }
  .play svg { width: 40px; height: 40px; stroke-width: 2.4; }
  .row2 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 12px; }
  .row2 button { height: 56px; }
  .volumeline { text-align: center; color: var(--faint); font-size: 12px; min-height: 16px; margin: 10px 0 0; }
</style>
</head>
<body>
<main class="wrap">
  <div class="brand">${BRAND.name}</div>
  <section class="card">
    <div class="title" id="title">Nothing playing</div>
    <div class="subtitle" id="subtitle"></div>
    <div class="note" id="note"></div>
    <div class="bar" id="bar"><div class="track"><div class="buffered" id="buffered"></div><div class="fill" id="fill"></div></div></div>
    <div class="times"><span id="pos">0:00</span><span id="dur"></span></div>
  </section>
  <section class="card">
    <div class="pad">
      <button class="wide" id="prev" aria-label="Previous episode">${ICONS.prev}</button>
      <button class="wide" id="back60" aria-label="Back one minute">${ICONS.back60}</button>
      <button class="wide" id="back10" aria-label="Back ten seconds">${ICONS.back10}</button>
      <button class="wide" id="fwd10" aria-label="Forward ten seconds">${ICONS.fwd10}</button>
      <button class="wide" id="fwd60" aria-label="Forward one minute">${ICONS.fwd60}</button>
      <button class="wide" id="next" aria-label="Next episode">${ICONS.next}</button>
      <button class="play" id="play" aria-label="Play or pause">${ICONS.play}</button>
    </div>
    <p class="volumeline" id="volume"></p>
    <div class="row2">
      <button id="voldown" aria-label="Quieter">${ICONS.voldown}</button>
      <button id="mute" aria-label="Mute">${ICONS.mute}</button>
      <button id="volup" aria-label="Louder">${ICONS.volup}</button>
      <button id="fullscreen" aria-label="Fullscreen">${ICONS.expand}</button>
    </div>
  </section>
</main>
<script>
(() => {
  "use strict";
  const base = location.pathname.replace(/\\/+$/, "");
  const state = { status: "idle", positionSec: 0, durationSec: 0, playing: false };
  const el = (id) => document.getElementById(id);
  const refs = {
    title: el("title"), subtitle: el("subtitle"), note: el("note"),
    fill: el("fill"), buffered: el("buffered"), pos: el("pos"), dur: el("dur"),
    prev: el("prev"), next: el("next"), play: el("play"), volume: el("volume"),
    bar: el("bar"),
  };
  const send = (body) => {
    fetch(base + "/command", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Cynora-Remote": "1" },
      body: JSON.stringify(body),
    }).catch(() => undefined);
  };
  const clock = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) sec = 0;
    const whole = Math.floor(sec);
    const h = Math.floor(whole / 3600);
    const m = Math.floor((whole % 3600) / 60);
    const s = whole % 60;
    return (h > 0 ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(s).padStart(2, "0");
  };
  const noteText = () => {
    switch (state.status) {
      case "starting": return state.note || "Warming up";
      case "resolving": return "Resolving torrent";
      case "buffering": return "Buffering";
      case "error": return state.note || "Playback stopped";
      default: return "";
    }
  };
  const render = () => {
    const idle = state.status === "idle";
    refs.title.textContent = idle ? "Nothing playing" : state.title || "Now playing";
    refs.subtitle.textContent = idle ? "" : state.subtitle || "";
    refs.note.textContent = noteText();
    const dur = state.durationSec || 0;
    const pos = dur ? Math.min(state.positionSec || 0, dur) : state.positionSec || 0;
    refs.pos.textContent = clock(pos);
    refs.dur.textContent = dur ? clock(dur) : "";
    refs.fill.style.width = dur ? (100 * pos) / dur + "%" : "0%";
    refs.buffered.style.width = dur && state.bufferedEnd ? (100 * Math.min(state.bufferedEnd, dur)) / dur + "%" : "0%";
    refs.play.innerHTML = state.playing ? ICONS.pause : ICONS.play;
    refs.prev.disabled = !state.canPrev;
    refs.next.disabled = !state.canNext;
    if (typeof state.accent === "string" && /^#[0-9a-fA-F]{6}$/.test(state.accent)) {
      document.documentElement.style.setProperty("--accent", state.accent);
    }
    const volume = Math.round((state.volume ?? 1) * 100);
    refs.volume.textContent = state.muted ? "Muted" : "Volume " + volume + "%";
  };
  const source = new EventSource(base + "/events");
  source.onmessage = (event) => {
    try {
      Object.assign(state, JSON.parse(event.data));
      render();
    } catch { /* a half-read chunk is retried by the stream */ }
  };
  source.onerror = () => {
    refs.note.textContent = "Connection lost, retrying";
  };
  const tap = (id, body) => el(id).addEventListener("click", () => send(body));
  tap("play", { type: "toggle-play" });
  tap("back10", { type: "seek", delta: -10 });
  tap("fwd10", { type: "seek", delta: 10 });
  tap("back60", { type: "seek", delta: -60 });
  tap("fwd60", { type: "seek", delta: 60 });
  tap("prev", { type: "episode", dir: "prev" });
  tap("next", { type: "episode", dir: "next" });
  tap("voldown", { type: "volume", delta: -0.1 });
  tap("volup", { type: "volume", delta: 0.1 });
  tap("mute", { type: "toggle-mute" });
  tap("fullscreen", { type: "toggle-fullscreen" });
  refs.bar.addEventListener("click", (event) => {
    const dur = state.durationSec || 0;
    if (!dur) return;
    const rect = refs.bar.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    send({ type: "seek-to", seconds: fraction * dur });
  });
  render();
})();
</script>
</body>
</html>`;
}

const ICONS = {
  prev: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 L10 12 L18 18 Z" fill="currentColor" stroke="none"/><path d="M7 5 V19"/></svg>`,
  next: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 L14 12 L6 18 Z" fill="currentColor" stroke="none"/><path d="M17 5 V19"/></svg>`,
  back60: arcIcon("back", "60"),
  fwd60: arcIcon("fwd", "60"),
  back10: arcIcon("back", "10"),
  fwd10: arcIcon("fwd", "10"),
  play: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5 L18.5 12 L8 18.5 Z" fill="currentColor" stroke="none"/></svg>`,
  volup: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 H8 L13 4.5 V19.5 L8 15 H4 Z"/><path d="M16.5 8.5 A 5 5 0 0 1 16.5 15.5"/><path d="M19 6 A 9 9 0 0 1 19 18"/></svg>`,
  voldown: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 H8 L13 4.5 V19.5 L8 15 H4 Z"/><path d="M16.5 9.5 H21.5"/><path d="M19 7 V12"/></svg>`,
  mute: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 H8 L13 4.5 V19.5 L8 15 H4 Z"/><path d="M16.5 9.5 L21 14.5"/><path d="M21 9.5 L16.5 14.5"/></svg>`,
  expand: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 V4 H9"/><path d="M20 15 V20 H15"/><path d="M15 4 H20 V9"/><path d="M9 20 H4 V15"/></svg>`,
};

/** Rewind/forward arc with the step size drawn inside (10 or 60). */
function arcIcon(direction: "back" | "fwd", label: string): string {
  const text = `<text x="12.5" y="15.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none" font-family="inherit" font-weight="600">${label}</text>`;
  const arc =
    direction === "back"
      ? `<path d="M4.6 8.6 A 8.2 8.2 0 1 1 4 13"/><path d="M4.6 4.2 V8.6 H9"/>`
      : `<path d="M19.4 8.6 A 8.2 8.2 0 1 0 20 13"/><path d="M19.4 4.2 V8.6 H15"/>`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${arc}${text}</svg>`;
}
