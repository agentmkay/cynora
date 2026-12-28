// Small IPC surface for the brand logo, the About version and the
// developer-mode panel (engine internals + engine log tail).

import { app, ipcMain } from "electron";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { EngineManager } from "../engine/EngineManager";

const LOGO_EXTENSIONS = ["png", "svg", "jpg", "jpeg", "webp", "gif"] as const;
const MAX_LOGO_BYTES = 4 * 1024 * 1024;
const LOG_TAIL_BYTES = 16 * 1024;
const LOG_TAIL_LINES = 140;

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/**
 * Where a custom logo is picked up from, in priority order:
 *   1. <userData>/brand/logo.*            (per-install override)
 *   2. ~/.capy/work/cynora-brand/logo.*   (the documented drop folder)
 *   3. <resources>/brand/logo.*           (file bundled with the app)
 */
function logoCandidates(): string[] {
  const candidates: string[] = [];
  for (const ext of LOGO_EXTENSIONS) {
    candidates.push(path.join(app.getPath("userData"), "brand", `logo.${ext}`));
  }
  for (const ext of LOGO_EXTENSIONS) {
    candidates.push(path.join(homedir(), ".capy", "work", "cynora-brand", `logo.${ext}`));
  }
  if (process.resourcesPath) {
    for (const ext of LOGO_EXTENSIONS) {
      candidates.push(path.join(process.resourcesPath, "brand", `logo.${ext}`));
    }
  }
  return candidates;
}

async function findBrandLogo(): Promise<string | null> {
  for (const candidate of logoCandidates()) {
    try {
      const info = await stat(candidate);
      if (!info.isFile() || info.size === 0 || info.size > MAX_LOGO_BYTES) continue;
      const ext = path.extname(candidate).slice(1).toLowerCase();
      const mime = MIME_BY_EXT[ext];
      if (!mime) continue;
      const bytes = await readFile(candidate);
      return `data:${mime};base64,${bytes.toString("base64")}`;
    } catch {
      // Missing or unreadable: try the next candidate.
    }
  }
  return null;
}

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

  ipcMain.handle("cynora:brand-logo", () => findBrandLogo());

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
