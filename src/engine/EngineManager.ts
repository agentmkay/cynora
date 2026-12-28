// EngineManager: owns the Elementum process for the Cynora app.
//
//   - spawn mode (default): launches the locally installed binary as a sidecar
//     on the configured port with an isolated data dir, then health-checks
//     /api/system/info until it answers.
//   - connect mode (dev): skips spawning and health-checks an already-running
//     engine instead. Enabled by setting an origin (CYNORA_ENGINE_URL).
//
// The engine owns torrents, library and watched state; this module only owns
// the process lifecycle. The binary is NOT part of this repository: it is
// fetched by scripts/get-engine.sh into engine/bin/ (gitignored).

import { spawn, type ChildProcess } from "node:child_process";
import { appendFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export type EngineState = "starting" | "ready" | "stopped" | "error";

export interface EngineStatus {
  state: EngineState;
  origin: string | null;
  version: string | null;
  mode: "spawn" | "connect" | null;
  binaryPath: string | null;
  dataDir: string | null;
  error: string | null;
  /** Spawn mode: this data dir is fresh, so first-run setup is under way. */
  firstRun?: boolean;
}

export interface EngineOptions {
  /** Connect mode: origin of an already-running engine, e.g. http://127.0.0.1:62220. Takes precedence. */
  origin?: string;
  /** Spawn mode: path to the elementum binary. Resolved from the app resources or the repo when unset. */
  binaryPath?: string;
  /** Spawn mode: isolated data dir (settings.json, profile, temp, torrents, library, downloads, logs). */
  dataDir?: string;
  /** Spawn mode: port for the engine's HTTP server. */
  port?: number;
  /** Spawn mode: the data dir was empty before this start (main seeds first-run settings). */
  firstRun?: boolean;
}

/**
 * Wave-1 test port. Elementum's production default is 65220.
 * (A brief suggested 66220: that is above the 65535 TCP limit - the engine
 * accepts it, then panics on listen. 62220 is the test port.)
 */
export const TEST_ENGINE_PORT = 62220;

/**
 * Installed apps use Elementum's production port, so a dev engine on the test
 * port and a real Cynora install never collide.
 */
export const PACKAGED_ENGINE_PORT = 65220;

/**
 * Elementum sidecar location: packaged apps bundle it under their resources
 * (electron-builder extraResources); dev clones fetch it with
 * scripts/get-engine.sh into engine/bin/ (gitignored).
 */
export function resolveEngineBinary(explicit?: string): string {
  const name = process.platform === "win32" ? "elementum.exe" : "elementum";
  if (explicit) return explicit;
  const bundled = process.resourcesPath ? path.join(process.resourcesPath, "engine", name) : null;
  if (bundled && existsSync(bundled)) return bundled;
  // Dev clone: fetched by scripts/get-engine.sh (gitignored). A missing file
  // is reported by the spawn path, with the fetch hint in the error.
  return path.resolve("engine", "bin", name);
}

const HEALTH_PATH = "/api/system/info";
const CONNECT_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 700;
const PER_ATTEMPT_TIMEOUT_MS = 3_000;
const STOP_GRACE_MS = 4_000;
/** A spawn that dies within this window retried on the next port: the most
 * common cause is the port already taken (the engine exits within a second). */
const FAST_EXIT_MS = 4_000;
const PORT_ATTEMPTS = 3;

const DATA_SUBDIRS = ["profile", "temp", "torrents", "library", "downloads"] as const;

export class EngineManager {
  private child: ChildProcess | null = null;
  private status: EngineStatus = emptyStatus();
  private listeners = new Set<(status: EngineStatus) => void>();
  private stopping = false;
  private lastSpawnedSettingsPath: string | null = null;
  private started = false;

  constructor(private readonly options: EngineOptions = {}) {}

  onStatus(listener: (status: EngineStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): EngineStatus {
    return this.status;
  }

  async start(): Promise<EngineStatus> {
    // The pre-start state is also "starting" (the renderer splashes on it), so
    // track the first start call separately: without it start() would no-op
    // forever.
    if (this.started) {
      if (this.status.state === "ready" || this.status.state === "starting") return this.status;
    }
    this.started = true;
    if (this.options.origin) return this.waitForHealth(this.options.origin, "connect");
    return this.spawnSidecar();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    const child = this.child;
    this.child = null;
    if (child?.pid) {
      // The engine is detached into its own process group: signal the whole
      // group so children die with it.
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
    // Last resort: sweep any engine instance still bound to this data dir.
    // Covers re-exec'd processes that left the original process group.
    this.sweepStaleEngines();
    this.stopping = false;
    this.setStatus({ state: "stopped" });
  }

  private sweepStaleEngines(): void {
    if (!this.lastSpawnedSettingsPath) return;
    try {
      // "--" keeps the leading dash of the pattern out of pgrep's own flags.
      const out = execFileSync("pgrep", ["-f", "--", `-configPath=${this.lastSpawnedSettingsPath}`], {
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

  private async spawnSidecar(): Promise<EngineStatus> {
    const dataDir = this.options.dataDir ?? path.resolve("engine/data");
    const binaryPath = this.options.binaryPath ?? resolveEngineBinary();
    const basePort = this.options.port ?? TEST_ENGINE_PORT;
    const firstRun = this.options.firstRun === true;

    if (!existsSync(binaryPath)) {
      this.setStatus({
        state: "error",
        origin: `http://127.0.0.1:${basePort}`,
        mode: "spawn",
        binaryPath,
        dataDir,
        error: `Elementum binary not found at ${binaryPath}${this.options.binaryPath ? "" : " - run scripts/get-engine.sh (dev) or reinstall the app"}`,
      });
      return this.status;
    }

    this.setStatus({
      state: "starting",
      origin: `http://127.0.0.1:${basePort}`,
      mode: "spawn",
      binaryPath,
      dataDir,
      error: null,
      firstRun,
    });

    await mkdir(dataDir, { recursive: true });
    for (const sub of DATA_SUBDIRS) {
      await mkdir(path.join(dataDir, sub), { recursive: true });
    }

    let attempt = 0;
    for (;;) {
      const port = basePort + attempt;
      // Abandoned children (a fast exit while trying the next port) must not
      // mark the engine errored; the flag is flipped once a child is kept.
      const abandoned = { value: true };
      const child = this.spawnEngine(binaryPath, dataDir, port, abandoned);
      this.child = child;
      const quickExit = await this.waitQuickExit(child, FAST_EXIT_MS);
      if (this.stopping) {
        // stop() ran during the exit window: stay stopped, spawn nothing more.
        abandoned.value = true;
        return this.status;
      }
      if (quickExit && attempt < PORT_ATTEMPTS - 1) {
        // A re-exec'd survivor may still hold the data dir; sweep before
        // trying the next port.
        this.lastSpawnedSettingsPath = path.join(dataDir, "settings.json");
        this.sweepStaleEngines();
        attempt += 1;
        continue;
      }
      if (quickExit) {
        // Every port failed; surface it (the retry attempts keep the exit
        // handler quiet on purpose).
        this.child = null;
        this.setStatus({
          state: "error",
          origin: `http://127.0.0.1:${basePort + attempt}`,
          mode: "spawn",
          binaryPath,
          dataDir,
          error: `engine process exited immediately on ports ${basePort}-${basePort + attempt} (code ${quickExit.code}, signal ${quickExit.signal ?? "none"})`,
        });
        return this.status;
      }
      abandoned.value = false;
      this.lastSpawnedSettingsPath = path.join(dataDir, "settings.json");
      return this.waitForHealth(`http://127.0.0.1:${port}`, "spawn");
    }
  }

  private spawnEngine(
    binaryPath: string,
    dataDir: string,
    port: number,
    abandoned: { value: boolean },
  ): ChildProcess {
    const args = [
      `-configPath=${path.join(dataDir, "settings.json")}`,
      "-localHost=127.0.0.1",
      `-localPort=${port}`,
      ...DATA_SUBDIRS.map((sub) => `-${sub === "temp" ? "temp" : sub}Path=${path.join(dataDir, sub)}`),
      `-logPath=${path.join(dataDir, "elementum.log")}`,
    ];

    const child = spawn(binaryPath, args, {
      cwd: dataDir,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    child.stdout?.on("data", (chunk: Buffer) => {
      void this.appendEngineLog(dataDir, chunk);
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      void this.appendEngineLog(dataDir, chunk);
    });
    child.on("error", (error) => {
      // spawn() itself failed (ENOENT, EACCES): resolve the quick-exit wait so
      // the port loop moves on, and surface the error once kept.
      if (!abandoned.value && !this.stopping) {
        this.setStatus({ state: "error", error: `engine spawn failed: ${String(error)}` });
      }
    });
    child.on("exit", (code, signal) => {
      if (this.child === child) this.child = null;
      if (!abandoned.value && !this.stopping) {
        this.setStatus({
          state: "error",
          error: `engine process exited (code ${code ?? "null"}, signal ${signal ?? "none"}) - see engine data elementum.log`,
        });
      }
    });
    return child;
  }

  /** Resolves with exit info if the child dies within `ms`, else null. */
  private waitQuickExit(
    child: ChildProcess,
    ms: number,
  ): Promise<{ code: number | null; signal: NodeJS.Signals | null } | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), ms);
      child.once("exit", (code, signal) => {
        clearTimeout(timer);
        resolve({ code, signal });
      });
      child.once("error", () => {
        // A spawn error never fires "exit"; treat it as the fastest exit.
        clearTimeout(timer);
        resolve({ code: -1, signal: null });
      });
    });
  }

  private async appendEngineLog(dataDir: string, chunk: Buffer | string): Promise<void> {
    try {
      await appendFile(path.join(dataDir, "elementum-stdout.log"), chunk);
    } catch {
      // Logging must never break the engine lifecycle.
    }
  }

  private async waitForHealth(
    origin: string,
    mode: "spawn" | "connect",
  ): Promise<EngineStatus> {
    this.setStatus({ state: "starting", origin, mode, error: null });
    const deadline = Date.now() + CONNECT_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const info = await this.probe(origin);
      if (info) {
        this.setStatus({ state: "ready", version: info.version, error: null });
        return this.status;
      }
      if (mode === "spawn" && !this.child) {
        // The process died while we were waiting; exit handler already set an error.
        return this.status;
      }
      await delay(POLL_INTERVAL_MS);
    }
    this.setStatus({
      state: "error",
      error: `engine did not answer ${HEALTH_PATH} within ${Math.round(CONNECT_TIMEOUT_MS / 1000)}s at ${origin}`,
    });
    return this.status;
  }

  private async probe(origin: string): Promise<{ version: string } | null> {
    try {
      const response = await fetch(`${origin}${HEALTH_PATH}`, {
        signal: AbortSignal.timeout(PER_ATTEMPT_TIMEOUT_MS),
      });
      if (!response.ok) return null;
      const body = (await response.json()) as { version?: string };
      return { version: body.version ?? "unknown" };
    } catch {
      return null;
    }
  }

  private setStatus(patch: Partial<EngineStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const listener of this.listeners) {
      listener(this.status);
    }
  }
}

function emptyStatus(): EngineStatus {
  // "starting", not "stopped": the renderer asks for status before start() has
  // run (first-run settings seeding) and must see the splash, not an offline
  // panel.
  return {
    state: "starting",
    origin: null,
    version: null,
    mode: null,
    binaryPath: null,
    dataDir: null,
    error: null,
  };
}

export function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
