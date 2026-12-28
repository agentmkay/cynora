// Electron glue for the update checker: a small state file in the userData
// directory (cadence timestamp + optional GitHub token), the IPC surface for
// the Settings panel, and the silent auto-check on launch. All check logic
// lives in updateCheck.ts; nothing here may throw into the app lifecycle.

import { app, BrowserWindow, ipcMain, shell } from "electron";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { checkForUpdate, RELEASES_URL, type UpdateOutcome } from "./updateCheck";

const FILE_NAME = "update-checker.json";
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

/** Snapshot the Settings panel renders. `state` is "unavailable" when the
 * last check could not verify anything (blocked without/rejected token,
 * transient network trouble); the renderer phrases that, the auto-check
 * itself stays silent. */
export interface UpdateStatus {
  currentVersion: string;
  state: "idle" | "checking" | "up-to-date" | "available" | "unavailable";
  latestVersion: string | null;
  releaseUrl: string | null;
  reason: "blocked" | "transient" | null;
  lastCheckedAt: number | null;
  tokenPresent: boolean;
}

interface StoredState {
  lastCheckAt: number | null;
  githubToken: string | null;
}

let state: StoredState = { lastCheckAt: null, githubToken: null };
let stateLoaded = false;
let lastOutcome: UpdateOutcome | null = null;
let inFlight: Promise<void> | null = null;
let getWindow: () => BrowserWindow | null = () => null;

function stateFile(): string {
  return path.join(app.getPath("userData"), FILE_NAME);
}

async function loadState(): Promise<void> {
  if (stateLoaded) return;
  stateLoaded = true;
  try {
    const parsed = JSON.parse(await readFile(stateFile(), "utf8")) as Record<string, unknown>;
    state = {
      lastCheckAt: typeof parsed.lastCheckAt === "number" ? parsed.lastCheckAt : null,
      githubToken: typeof parsed.githubToken === "string" && parsed.githubToken ? parsed.githubToken : null,
    };
  } catch {
    // Missing or unreadable file: defaults (no timestamp, no token).
  }
}

async function saveState(): Promise<void> {
  const file = stateFile();
  const tmp = `${file}.${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.tmp`;
  try {
    await mkdir(app.getPath("userData"), { recursive: true });
    await writeFile(tmp, JSON.stringify(state, null, 2), "utf8");
    await rename(tmp, file);
  } catch (error) {
    console.warn("[updates] could not persist update-checker state:", error);
  }
}

function statusSnapshot(): UpdateStatus {
  const outcome = lastOutcome;
  return {
    currentVersion: app.getVersion(),
    state: inFlight
      ? "checking"
      : outcome === null
        ? "idle"
        : outcome.kind === "available"
          ? "available"
          : outcome.kind === "up-to-date"
            ? "up-to-date"
            : "unavailable",
    latestVersion: outcome?.kind === "available" ? outcome.latestVersion : null,
    releaseUrl: outcome?.kind === "available" ? outcome.releaseUrl : null,
    reason: outcome?.kind === "unavailable" ? outcome.reason : null,
    lastCheckedAt: state.lastCheckAt,
    tokenPresent: state.githubToken !== null,
  };
}

function pushStatus(): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send("cynora:updates-status", statusSnapshot());
  }
}

async function doCheck(): Promise<void> {
  await loadState();
  const outcome = await checkForUpdate(app.getVersion(), state.githubToken);
  lastOutcome = outcome;
  // The cadence timestamp is stored whenever GitHub actually answered (any
  // status, including the private-repo 404). A request that never completed
  // leaves the old timestamp so the next launch retries.
  if (outcome.kind !== "unavailable" || outcome.reason !== "transient") {
    state.lastCheckAt = Date.now();
    await saveState();
  }
}

/** Runs one check; concurrent calls share the in-flight one. Pushes the fresh
 * status to the renderer when it settles. */
async function runCheck(): Promise<void> {
  if (inFlight) return inFlight;
  const task = doCheck().finally(() => {
    inFlight = null;
  });
  inFlight = task;
  try {
    await task;
  } catch (error) {
    // doCheck only fails on unexpected bugs; keep the app unaffected.
    console.warn("[updates] check failed:", error);
  } finally {
    pushStatus();
  }
}

/** Launch-time auto-check: at most once every 24h, fire-and-forget, silent. */
export function maybeAutoCheck(): void {
  void (async () => {
    await loadState();
    if (state.lastCheckAt && Date.now() - state.lastCheckAt < CHECK_INTERVAL_MS) return;
    await runCheck();
  })().catch((error: unknown) => {
    console.warn("[updates] auto-check failed:", error);
  });
}

export function registerUpdatesIpc(getWin: () => BrowserWindow | null): void {
  getWindow = getWin;
  ipcMain.handle("cynora:updates-get", () => statusSnapshot());
  ipcMain.handle("cynora:updates-check-now", async () => {
    await runCheck();
    return statusSnapshot();
  });
  ipcMain.handle("cynora:updates-set-token", async (_event, token: unknown) => {
    await loadState();
    state.githubToken = typeof token === "string" && token.trim() ? token.trim() : null;
    await saveState();
    // A freshly pasted token re-checks at once: the private repo flips from
    // 404 to real data in the same click.
    if (state.githubToken) await runCheck();
    pushStatus();
    return statusSnapshot();
  });
  ipcMain.handle("cynora:updates-open-releases", () => {
    void shell.openExternal(RELEASES_URL).catch(() => undefined);
  });
}
