// Electron main process: window, engine lifecycle, IPC and the dev screenshot
// capture flow (CYNORA_CAPTURE_DIR).

import { app, BrowserWindow, ipcMain } from "electron";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { EngineManager } from "../engine/EngineManager";
import { initProfilesStorage, registerProfilesIpc } from "./profilesPersistence";
import { BRAND } from "../ui/theme/theme";

// Dev runs keep profiles in a separate userData dir (Cynora-Dev).
initProfilesStorage();

// Capture tours walk screens on renderer timers; keep the renderer unthrottled
// even while the window is not frontmost.
app.commandLine.appendSwitch("disable-renderer-backgrounding");

const appRoot = app.getAppPath();

const engine = new EngineManager({
  // Connect mode (dev): point at an engine that is already running.
  origin: process.env.CYNORA_ENGINE_URL,
  // Spawn mode (default): sidecar binary + isolated data dir from the repo.
  binaryPath: process.env.CYNORA_ENGINE_BIN ?? path.join(appRoot, "engine", "bin", "elementum"),
  dataDir: process.env.CYNORA_ENGINE_DATA ?? path.join(appRoot, "engine", "data"),
  port: process.env.CYNORA_ENGINE_PORT ? Number(process.env.CYNORA_ENGINE_PORT) : undefined,
});

let win: BrowserWindow | null = null;
let capturesDone = 0;
const captureDir = process.env.CYNORA_CAPTURE_DIR;
const captureTarget = Number(process.env.CYNORA_CAPTURE_COUNT ?? "2");

function createWindow(): void {
  win = new BrowserWindow({    width: 1400,
    height: 880,
    minWidth: 1024,
    minHeight: 640,
    title: BRAND.name,
    backgroundColor: "#07080a",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 18, y: 20 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.once("ready-to-show", () => {
    win?.show();
    if (captureDir) {
      // Screenshot runs walk screens on renderer timers; never throttle them
      // even if the window is not frontmost.
      win?.webContents.setBackgroundThrottling(false);
      win?.focus();
    }
  });
  // Keep the brand window title even when the page sets its own.
  win.on("page-title-updated", (event) => event.preventDefault());
  win.on("closed", () => {
    win = null;
  });
  if (captureDir) {
    // Surface renderer logs in the terminal during capture runs.
    win.webContents.on("console-message", (_event, _level, message) => {
      console.log(`[renderer] ${message}`);
    });
  }

  const base =
    process.env.VITE_DEV_SERVER_URL ??
    `file://${path.join(__dirname, "..", "dist", "renderer", "index.html")}`;
  // Capture runs get the tour flag, an optional clean-slate flag, and (in
  // connect mode) the engine origin so pre-gate seeding fetches the right
  // engine without waiting for the gate.
  const captureParams = ["capture=1"];
  if (process.env.CYNORA_CAPTURE_RESET) captureParams.push("reset=1");
  if (process.env.CYNORA_ENGINE_URL) captureParams.push(`engine=${process.env.CYNORA_ENGINE_URL}`);
  const url = captureDir
    ? `${base}${base.includes("?") ? "&" : "?"}${captureParams.join("&")}`
    : base;
  void win.loadURL(url);
}

function registerIpc(): void {
  ipcMain.handle("cynora:engine-status", () => engine.getStatus());
  registerProfilesIpc();

  ipcMain.on("cynora:capture-ready", async (_event, name: string) => {
    if (!captureDir || !win) return;
    // "__" shots are sequencing markers only; they never write a file.
    if (name.startsWith("__")) {
      capturesDone += 1;
      console.log(`[capture] marker ${name} (${capturesDone}/${captureTarget})`);
      if (capturesDone >= captureTarget) app.quit();
      return;
    }
    console.log(`[capture] ready: ${name} (${capturesDone}/${captureTarget})`);
    try {
      const image = await win.webContents.capturePage();
      await mkdir(captureDir, { recursive: true });
      await writeFile(path.join(captureDir, `${name}.png`), image.toPNG());
      capturesDone += 1;
      console.log(`[capture] wrote ${name}.png`);
    } catch (error) {
      console.error("[capture] screenshot failed:", error);
    }
    if (name === "home") {
      win.webContents.send("cynora:capture-next");
      // Watchdog: never leave a stalled capture run open. Stretchable for
      // longer capture tours (CYNORA_CAPTURE_WATCHDOG_MS).
      const watchdogMs = Number(process.env.CYNORA_CAPTURE_WATCHDOG_MS ?? "30000");
      setTimeout(() => {
        if (capturesDone < captureTarget) {
          console.error(`[capture] watchdog: stalled after home (${capturesDone}/${captureTarget})`);
          app.quit();
        }
      }, watchdogMs).unref?.();
      return;
    }
    if (capturesDone >= captureTarget) app.quit();
  });
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  engine.onStatus((status) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send("cynora:engine-status", status);
    }
  });
  void engine.start().catch((error: unknown) => {
    console.error("engine start failed:", error);
  });
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on("window-all-closed", () => {
  app.quit();
});

let engineStopped = false;
app.on("will-quit", (event) => {
  if (engineStopped) return;
  // Reaping the engine is async: hold the quit until stop() has finished.
  event.preventDefault();
  void engine
    .stop()
    .catch(() => undefined)
    .then(() => {
      engineStopped = true;
      app.exit(0);
    });
});
