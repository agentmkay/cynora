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
}

export interface EngineOptions {
  /** Connect mode: origin of an already-running engine, e.g. http://127.0.0.1:66220. Takes precedence. */
  origin?: string;
  /** Spawn mode: path to the elementum binary. */
  binaryPath?: string;
  /** Spawn mode: isolated data dir (settings.json, profile, temp, torrents, library, downloads, logs). */
  dataDir?: string;
  /** Spawn mode: port for the engine's HTTP server. */
  port?: number;
}

/**
 * Wave-1 test port. Elementum's production default is 65220.
 * (A brief suggested 66220: that is above the 65535 TCP limit - the engine
 * accepts it, then panics on listen. 62220 is the test port.)
 */
export const TEST_ENGINE_PORT = 62220;

const HEALTH_PATH = "/api/system/info";
const CONNECT_TIMEOUT_MS = 90_000;
const POLL_INTERVAL_MS = 700;
const PER_ATTEMPT_TIMEOUT_MS = 3_000;
const STOP_GRACE_MS = 4_000;

const DATA_SUBDIRS = ["profile", "temp", "torrents", "library", "downloads"] as const;

export class EngineManager {
  private child: ChildProcess | null = null;
  private status: EngineStatus = emptyStatus();
  private listeners = new Set<(status: EngineStatus) => void>();
  private stopping = false;
  private lastSpawnedSettingsPath: string | null = null;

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
    if (this.status.state === "ready" || this.status.state === "starting") return this.status;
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
      const out = execFileSync("pgrep", ["-f", `-configPath=${this.lastSpawnedSettingsPath}`], {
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
    const binaryPath = this.options.binaryPath ?? path.resolve("engine/bin/elementum");
    const port = this.options.port ?? TEST_ENGINE_PORT;
    const origin = `http://127.0.0.1:${port}`;

    if (!existsSync(binaryPath)) {
      this.setStatus({
        state: "error",
        origin,
        mode: "spawn",
        binaryPath,
        dataDir,
        error: `Elementum binary not found at ${binaryPath} - run scripts/get-engine.sh`,
      });
      return this.status;
    }

    this.setStatus({ state: "starting", origin, mode: "spawn", binaryPath, dataDir, error: null });

    await mkdir(dataDir, { recursive: true });
    for (const sub of DATA_SUBDIRS) {
      await mkdir(path.join(dataDir, sub), { recursive: true });
    }

    const args = [
      `-configPath=${path.join(dataDir, "settings.json")}`,
      "-localHost=127.0.0.1",
      `-localPort=${port}`,
      ...DATA_SUBDIRS.map((sub) => `-${sub === "temp" ? "temp" : sub}Path=${path.join(dataDir, sub)}`),
      `-logPath=${path.join(dataDir, "elementum.log")}`,
    ];
    this.lastSpawnedSettingsPath = path.join(dataDir, "settings.json");

    this.child = spawn(binaryPath, args, {
      cwd: dataDir,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.child.stdout?.on("data", (chunk: Buffer) => {
      void this.appendEngineLog(dataDir, chunk);
    });
    this.child.stderr?.on("data", (chunk: Buffer) => {
      void this.appendEngineLog(dataDir, chunk);
    });
    this.child.on("exit", (code, signal) => {
      this.child = null;
      if (!this.stopping) {
        this.setStatus({
          state: "error",
          error: `engine process exited (code ${code ?? "null"}, signal ${signal ?? "none"}) - see engine/data/elementum.log`,
        });
      }
    });

    return this.waitForHealth(origin, "spawn");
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
  return {
    state: "stopped",
    origin: null,
    version: null,
    mode: null,
    binaryPath: null,
    dataDir: null,
    error: null,
  };
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
