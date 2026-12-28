// Main-process side of the local profile store: a small JSON file in the
// Electron userData directory, read and written over two IPC channels. All
// profile logic lives in src/store/profiles.ts (renderer); this module only
// guards the file: schema check on save, atomic write, no secrets stored.

import { app, ipcMain } from "electron";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseSnapshot, type ProfilesSnapshot } from "../store/profilesTypes";

const FILE_NAME = "profiles.json";

/** Dev runs (electron .) keep their profiles out of the packaged app's data
 * dir, so verification seeds never leak into the real Cynora profile file.
 * CYNORA_USER_DATA overrides the dev dir name so parallel dev instances can
 * run side by side (each Electron user data dir must be exclusive) - and it
 * also works for packaged launches, so a packaged build can be verified
 * against an isolated data dir without ever touching the real one. */
export function initProfilesStorage(): void {
  if (!app.isPackaged || process.env.CYNORA_USER_DATA) {
    const dirName = process.env.CYNORA_USER_DATA || "Cynora-Dev";
    app.setPath("userData", path.join(app.getPath("appData"), dirName));
  }
}

function profilesFile(): string {
  return path.join(app.getPath("userData"), FILE_NAME);
}

async function loadSnapshot(): Promise<ProfilesSnapshot | null> {
  try {
    const text = await readFile(profilesFile(), "utf8");
    return parseSnapshot(JSON.parse(text));
  } catch {
    return null;
  }
}

async function saveSnapshot(value: unknown): Promise<boolean> {
  const snapshot = parseSnapshot(value);
  if (!snapshot) return false;
  const file = profilesFile();
  const tmp = `${file}.${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}.tmp`;
  await mkdir(app.getPath("userData"), { recursive: true });
  await writeFile(tmp, JSON.stringify(snapshot, null, 2), "utf8");
  await rename(tmp, file);
  return true;
}

// One write at a time: concurrent saves would collide on the tmp file.
let writeChain: Promise<unknown> = Promise.resolve();

function queuedSave(value: unknown): Promise<boolean> {
  const run = writeChain.then(() => saveSnapshot(value));
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export function registerProfilesIpc(): void {
  ipcMain.handle("cynora:profiles-load", () => loadSnapshot());
  ipcMain.handle("cynora:profiles-save", (_event, value: unknown) => queuedSave(value));
}
