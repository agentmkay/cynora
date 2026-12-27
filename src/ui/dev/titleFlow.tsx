import { useEffect } from "react";
import { captureMode, captureReady, waitForImages } from "../capture";

// Dev-only screenshot choreography for the title-pages seam, driven by the
// Electron capture flow (CYNORA_CAPTURE_DIR). Mounts nothing and does nothing
// unless the app was loaded with ?capture=titles. It walks the real UI:
// home -> movie title -> show title -> season switch -> episode -> player,
// then a cast member's filmography, calling captureReady at each stop.
// Navigation goes through location.hash (HashRouter) so the flow survives
// StrictMode double-mounts and unmounts; the module guard keeps it single.

const MOVIE_PATH = "/title/movie/438631"; // Dune (2021)
const SHOW_PATH = "/title/show/259909"; // Dexter: Resurrection (S1 -> S2)
const PERSON_PATH = "/person/1190668"; // Timothee Chalamet, from Dune's cast

let flowStarted = false;

function goTo(path: string): void {
  window.location.hash = `#${path}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(selector: string, timeoutMs = 20_000): Promise<Element | null> {
  const started = Date.now();
  for (;;) {
    const found = document.querySelector(selector);
    if (found) return found;
    if (Date.now() - started >= timeoutMs) return null;
    await sleep(200);
  }
}

/** The wave-1 search capture opens the dropdown; close and clear it after its shot. */
function closeSearchDropdown(): void {
  const input = document.querySelector<HTMLInputElement>(".searchbox input");
  if (input) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, "");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.blur();
  }
  document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
}

function nextCaptureShot(): Promise<void> {
  return new Promise((resolve) => {
    const bridge = window.cynora;
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    if (!bridge) {
      void sleep(2500).then(finish);
      return;
    }
    bridge.onCaptureNext(finish);
    void sleep(15_000).then(finish); // never hang the flow if the event is missed
  });
}

async function captureAt(path: string, name: string, selector: string, imageWaitMs: number): Promise<boolean> {
  const found = await waitFor(selector);
  if (!found) {
    console.error(`[title-capture] ${name}: ${selector} never appeared`);
    return false;
  }
  await waitForImages(imageWaitMs);
  await sleep(350);
  captureReady(name);
  console.log(`[title-capture] shot ${name} at ${path}`);
  return true;
}

async function runFlow(): Promise<void> {
  console.log("[title-capture] flow start");
  // 1. Home shot is taken by HomePage; the wave-1 search capture follows it.
  await nextCaptureShot();
  await sleep(2600); // let the search dropdown finish its own shot
  closeSearchDropdown();

  // 2. Movie detail page.
  goTo(MOVIE_PATH);
  if (!(await captureAt(MOVIE_PATH, "title-movie", ".title-hero", 8_000))) return;

  // 3. Show detail page, season 1.
  goTo(SHOW_PATH);
  if (!(await captureAt(SHOW_PATH, "title-show", ".season-select", 8_000))) return;

  // 4. Switch to season 2 through the real select handler.
  const select = document.querySelector<HTMLSelectElement>(".season-select");
  const setter = select
    ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set
    : undefined;
  if (select && setter) {
    const target = Array.from(select.options).find((option) => option.value === "2");
    if (target) {
      setter.call(select, "2");
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await sleep(300);
      if (
        !(await captureAt(
          SHOW_PATH,
          "title-show-s2",
          ".episode-list .episode-row:not(.skeleton-row)",
          8_000,
        ))
      ) {
        return;
      }
      // The episode list sits below the fold; bring it into the next shot.
      document.querySelector(".episode-list")?.scrollIntoView({ behavior: "instant", block: "start" });
      await sleep(450);
      captureReady("title-show-s2-episodes");
    }
  } else {
    console.error("[title-capture] season select not drivable");
  }

  // 5. Episode click routes to the player with episode params.
  const scroller = document.querySelector(".content");
  scroller?.scrollTo({ top: 0 });
  const episodeRow = document.querySelector<HTMLElement>(
    ".episode-list .episode-row:not(.skeleton-row)",
  );
  if (episodeRow) {
    episodeRow.click();
    await sleep(1000);
    await captureAt("/player", "player-episode", ".stub", 2_000);
  } else {
    console.error("[title-capture] no episode row to click");
  }

  // 6. Cast member filmography.
  goTo(PERSON_PATH);
  await captureAt(PERSON_PATH, "person-films", ".person-name", 6_000);

  console.log("[title-capture] flow done");
}

export function TitleCaptureFlow() {
  useEffect(() => {
    const active =
      captureMode && new URLSearchParams(window.location.search).get("capture") === "titles";
    if (!active || flowStarted) return;
    flowStarted = true;
    void runFlow();
  }, []);

  return null;
}
