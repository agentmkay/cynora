// Dev-only capture tour (runs only under ?capture=1, driven by
// CYNORA_CAPTURE_DIR). Seeds two real profiles through the real store, walks
// every profile/library screen, and lets each page take its own screenshot.
// Renders null and does nothing outside capture mode.

import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { getMovie, listMovies } from "../api/endpoints";
import type { MediaItem } from "../api/types";
import { captureMode, captureReady, waitForShot } from "./capture";
import { useProfiles, type ProfilesStore } from "../store/profiles";
import type { ResumePoint } from "../store/progressContract";
import type { WatchlistEntry } from "../store/profilesTypes";

interface TourContext {
  storeRef: { current: ProfilesStore };
  navigate: (to: string) => void;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const t0 = Date.now();
function mark(step: string): void {
  console.log(`[tour] ${step} +${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

async function fetchSeedItems(): Promise<MediaItem[]> {
  try {
    const page = await listMovies("trending", { limit: 6 });
    return page.items.filter((item) => item.poster).slice(0, 4);
  } catch (error) {
    console.error("[capture] seed catalog fetch failed:", error);
    return [];
  }
}

async function fetchDurationSeconds(item: MediaItem): Promise<number | null> {
  if (item.type !== "movie") return null;
  try {
    const details = await getMovie(item.tmdb_id);
    return details.runtime ? details.runtime * 60 : null;
  } catch {
    return null;
  }
}

async function buildSeedContent(
  items: MediaItem[],
): Promise<{ watchlist: WatchlistEntry[]; resumePoints: ResumePoint[] }> {
  const durations = await Promise.all(items.map(fetchDurationSeconds));
  const now = Date.now();
  const hours = 3_600_000;

  const watchlist: WatchlistEntry[] = items.map((item, index) => ({
    type: item.type,
    tmdbId: item.tmdb_id,
    title: item.title,
    year: item.year,
    poster: item.poster,
    addedAt: now - (index + 1) * 7 * hours,
  }));

  const progressSteps = [0.18, 0.42, 0.61, 0.79];
  const ageSteps = [1 * hours, 26 * hours, 3 * 24 * hours, 9 * 24 * hours];
  const resumePoints: ResumePoint[] = items.map((item, index) => {
    const durationSeconds = durations[index] ?? null;
    const progress = progressSteps[index] ?? 0.3;
    return {
      id: `${item.type}:${item.tmdb_id}`,
      kind: item.type,
      tmdbId: item.tmdb_id,
      title: item.title,
      poster: item.poster,
      progress,
      positionSeconds: durationSeconds ? Math.round(durationSeconds * progress) : 24 * 60,
      durationSeconds,
      updatedAt: now - (ageSteps[index] ?? hours),
      episode: null,
    };
  });

  return { watchlist, resumePoints };
}

async function runTour({ storeRef, navigate }: TourContext): Promise<void> {
  // 1. Wait for the profile snapshot to arrive.
  let snapshot = storeRef.current.snapshot;
  for (let i = 0; i < 300 && !snapshot; i += 1) {
    await sleep(100);
    snapshot = storeRef.current.snapshot;
  }
  mark("snapshot loaded");
  if (!snapshot) {
    console.error("[capture] profile snapshot never loaded");
    captureReady("__done");
    return;
  }

  // Optional clean slate for deterministic tours (CYNORA_CAPTURE_RESET=1).
  const reset = new URLSearchParams(window.location.search).get("reset") === "1";
  if (reset) {
    storeRef.current.resetAll();
    for (let i = 0; i < 100 && storeRef.current.profiles.length > 0; i += 1) await sleep(50);
  }
  if (storeRef.current.profiles.length > 0 && !storeRef.current.activeProfile) {
    // Interrupted earlier run: re-enter the app so the tour can proceed.
    storeRef.current.setActiveProfile(storeRef.current.profiles[0]?.id ?? null);
  }

  mark("gate settled");
  if (storeRef.current.profiles.length === 0) {
    await waitForShot("onboarding");
    mark("onboarding wait done");
  }

  // 2. Two profiles through the real store. The first is created with its
  // seed content in one write, so the app never shows a half-seeded home.
  // Re-runs reuse existing profiles and skip re-seeding (idempotent).
  const seedItems = await fetchSeedItems();
  mark("seed items fetched");
  const existing = storeRef.current.profiles;
  const mayaFound = existing.find((profile) => profile.name === "Maya");
  const maya =
    mayaFound ??
    storeRef.current.createProfile({
      name: "Maya",
      avatarId: "fox",
      ...(await buildSeedContent(seedItems)),
    });
  const leo =
    existing.find((profile) => profile.name === "Leo") ??
    storeRef.current.createProfile({ name: "Leo", avatarId: "robot" });
  if (!maya || !leo) {
    console.error("[capture] profile creation failed");
    captureReady("__done");
    return;
  }

  mark("profiles created");
  // 3. Home (wave-1 shot) + search dropdown, then walk the seam pages.
  await waitForShot("search");
  mark("home+search shots done");
  navigate("/profile");
  await waitForShot("profiles");
  mark("profiles page shot");
  navigate("/library");
  await waitForShot("library");
  mark("library shot");
  navigate("/library?tab=watchlist");
  await waitForShot("library-watchlist");
  mark("watchlist shot");
  navigate("/settings");
  await waitForShot("settings");
  mark("settings shot");

  // 4. Profile B proves the separation: empty watchlist, empty resume row.
  storeRef.current.setActiveProfile(leo.id);
  navigate("/?shot=home-b");
  await waitForShot("home-b");

  // 5. Picker, then restore profile A and finish (main quits on the count).
  storeRef.current.setActiveProfile(null);
  await waitForShot("picker");
  mark("picker shot");
  storeRef.current.setActiveProfile(maya.id);
  await sleep(500);
  captureReady("__done");
}

export function CaptureTour() {
  const store = useProfiles();
  const navigate = useNavigate();
  const storeRef = useRef(store);
  storeRef.current = store;
  const started = useRef(false);

  useEffect(() => {
    if (!captureMode || started.current) return;
    started.current = true;
    void runTour({ storeRef, navigate: (to: string) => navigate(to) });
  }, [navigate]);

  return null;
}
