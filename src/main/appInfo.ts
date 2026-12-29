// Small IPC surface for the About version and the developer-mode panel
// (engine internals + engine log tail).

import { app, ipcMain } from "electron";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { EngineManager } from "../engine/EngineManager";

const LOG_TAIL_BYTES = 16 * 1024;
const LOG_TAIL_LINES = 140;

async function tailFile(filePath: string): Promise<string[] | null> {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return null;
    const handle = await readFile(filePath, { encoding: "utf8", flag: "r" });
    const text = handle.length > LOG_TAIL_BYTES ? handle.slice(-LOG_TAIL_BYTES) : handle;
    const lines = text.split("\n").filter((line) => line.length > 0);
    return lines.slice(-LOG_TAIL_LINES);
  } catch {
    return null;
  }
}

export function engineLogPaths(dataDir: string | null): { log: string; stdout: string } {
  const base = dataDir ?? path.resolve("engine", "data");
  return {
    log: path.join(base, "elementum.log"),
    stdout: path.join(base, "elementum-stdout.log"),
  };
}

export function registerAppInfoIpc(engine: EngineManager): void {
  ipcMain.handle("cynora:app-version", () => app.getVersion());

  ipcMain.handle("cynora:dev-info", async () => {
    const status = engine.getStatus();
    const paths = engineLogPaths(status.dataDir);
    // The stdout capture is the livelier file (spawn mode appends to it);
    // fall back to the engine's own log when it does not exist yet.
    const tail =
      existsSync(paths.stdout) ? await tailFile(paths.stdout) : await tailFile(paths.log);
    let port: number | null = null;
    if (status.origin) {
      try {
        port = new URL(status.origin).port ? Number(new URL(status.origin).port) : null;
      } catch {
        port = null;
      }
    }
    return {
      appVersion: app.getVersion(),
      engine: status,
      port,
      logPath: existsSync(paths.stdout) ? paths.stdout : paths.log,
      logTail: tail,
    };
  });
}
