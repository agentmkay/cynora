// First-run engine settings.
//
// On a fresh data dir the bundled engine would start with its own defaults.
// Cynora pins two of them before the first start, and the way to set them is
// to let the binary mint its own settings.json (a hand-written file is
// rejected at startup: Elementum validates the full Info/Platform blocks),
// patch it, and move it into place:
//
//   providers_source = 1    "Search torrents with": Built-in search. Cynora
//                           never has Kodi attached, and "Automatic" (the
//                           engine's default, 0) is defined by what Kodi has.
//   greeting_enabled = false  the "daemon has started" notice would flash in
//                           the app on every launch.
//
// If anything in this dance fails, the app falls back to the engine's own
// defaults: it still works, just unpinned.

import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { delay, processAlive } from "../engine/EngineManager";

const SUBDIRS = ["profile", "temp", "torrents", "library", "downloads"] as const;
const HEALTH_PATH = "/api/system/info";
const READY_TIMEOUT_MS = 25_000;
const POLL_MS = 500;
const PROBE_TIMEOUT_MS = 2_500;
const STOP_GRACE_MS = 3_000;

interface EngineSettingsFile {
  Version?: number;
  Info?: Record<string, unknown>;
  Platform?: Record<string, unknown>;
  Settings?: Record<string, unknown>;
}

/** Mints dataDir/settings.json with Cynora's defaults on a fresh data dir. */
export async function seedEngineSettings(
  binaryPath: string,
  dataDir: string,
  port: number,
): Promise<void> {
  const settingsPath = path.join(dataDir, "settings.json");
  if (existsSync(settingsPath) || !existsSync(binaryPath)) return;

  const stage = `${dataDir}-setup`;
  try {
    await rm(stage, { recursive: true, force: true });
    await mkdir(stage, { recursive: true });
    for (const sub of SUBDIRS) {
      await mkdir(path.join(stage, sub), { recursive: true });
    }

    const args = [
      `-configPath=${path.join(stage, "settings.json")}`,
      "-localHost=127.0.0.1",
      `-localPort=${port}`,
      ...SUBDIRS.map((sub) => `-${sub}Path=${path.join(stage, sub)}`),
      `-logPath=${path.join(stage, "elementum.log")}`,
    ];
    const child = spawn(binaryPath, args, {
      cwd: stage,
      detached: true,
      stdio: "ignore",
    });
    const ready = await waitForHealth(port);
    await stopStage(child, path.join(stage, "settings.json"));
    const generated = path.join(stage, "settings.json");
    if (!ready || !existsSync(generated)) return;

    const parsed = JSON.parse(await readFile(generated, "utf8")) as EngineSettingsFile;
    const settings = parsed.Settings;
    const info = parsed.Info;
    if (!settings || !info) return;
    settings.providers_source = 1;
    settings.greeting_enabled = false;
    info.Home = path.join(dataDir, "profile");
    info.Profile = path.join(dataDir, "profile");
    info.TempPath = path.join(dataDir, "temp");
    settings.download_path = path.join(dataDir, "downloads");
    settings.library_path = path.join(dataDir, "library");
    settings.torrents_path = path.join(dataDir, "torrents");

    await mkdir(dataDir, { recursive: true });
    for (const sub of SUBDIRS) {
      await mkdir(path.join(dataDir, sub), { recursive: true });
    }
    await writeFile(settingsPath, JSON.stringify(parsed, null, 4), "utf8");
  } catch {
    // Fall back to the engine's own defaults.
  } finally {
    await rm(stage, { recursive: true, force: true }).catch(() => undefined);
  }
}

async function waitForHealth(port: number): Promise<boolean> {
  const origin = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}${HEALTH_PATH}`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      if (response.ok) return true;
    } catch {
      // Not up yet.
    }
    await delay(POLL_MS);
  }
  return false;
}

async function stopStage(child: ChildProcess, settingsPath: string): Promise<void> {
  if (child.pid) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      try {
        child.kill("SIGTERM");
      } catch {
        // already gone
      }
    }
    const deadline = Date.now() + STOP_GRACE_MS;
    while (Date.now() < deadline && processAlive(child.pid)) {
      await delay(200);
    }
    if (processAlive(child.pid)) {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // already gone
      }
      try {
        child.kill("SIGKILL");
      } catch {
        // already gone
      }
    }
  }
  // Re-exec'd survivors keep the stage dir alive; sweep them by configPath.
  // "--" keeps the leading dash of the pattern out of pgrep's own flags.
  try {
    const out = execFileSync("pgrep", ["-f", "--", `-configPath=${settingsPath}`], {
      encoding: "utf8",
    });
    for (const pidText of out.split("\n").filter(Boolean)) {
      try {
        process.kill(Number(pidText), "SIGKILL");
      } catch {
        // already gone
      }
    }
  } catch {
    // pgrep found no matching process: nothing to sweep.
  }
}
