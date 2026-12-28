// Main-process side of app-wide settings: a small JSON file in Electron's
// userData directory over two IPC channels. All settings logic lives in the
// renderer (src/store/appSettings.tsx); this module only guards the file.

import { app, ipcMain } from "electron";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const FILE_NAME = "app-settings.json";

function settingsFile(): string {
  return path.join(app.getPath("userData"), FILE_NAME);
}

async function loadSettings(): Promise<unknown> {
  try {
    return JSON.parse(await readFile(settingsFile(), "utf8"));
  } catch {
    return null;
  }
}

async function saveSettings(value: unknown): Promise<boolean> {
  // Only objects are ever stored; the renderer owns validation.
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const file = settingsFile();
  const tmp = `${file}.${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.tmp`;
  await mkdir(app.getPath("userData"), { recursive: true });
  await writeFile(tmp, JSON.stringify(value, null, 2), "utf8");
  await rename(tmp, file);
  return true;
}

export function registerSettingsIpc(): void {
  ipcMain.handle("cynora:settings-load", () => loadSettings());
  ipcMain.handle("cynora:settings-save", (_event, value: unknown) => saveSettings(value));
}
