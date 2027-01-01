// Electron main process: window, engine lifecycle, IPC and the dev screenshot
// capture flow (CYNORA_CAPTURE_DIR).

import { app, BrowserWindow, ipcMain, session } from "electron";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  EngineManager,
  PACKAGED_ENGINE_PORT,
  TEST_ENGINE_PORT,
  resolveEngineBinary,
} from "../engine/EngineManager";
import { seedEngineSettings } from "./engineSetup";
import { registerSettingsIpc } from "./appSettingsPersistence";
import { registerAppInfoIpc } from "./appInfo";
import { initProfilesStorage, registerProfilesIpc } from "./profilesPersistence";
import { maybeAutoCheck, registerUpdatesIpc } from "./updateChecker";
import { RemoteShare } from "./remoteServer";
import { BRAND } from "../ui/theme/theme";

// Dev runs keep profiles in a separate userData dir (Cynora-Dev).
initProfilesStorage();

// One Cynora at a time: a second launch focuses the running app instead of
// spawning a competing engine on the same port.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  run();
}

function run(): void {
  // Capture tours walk screens on renderer timers; keep the renderer
  // unthrottled even while the window is not frontmost. Background timer
  // throttling stays off for the same reason: the phone remote's snapshot
  // rhythm and the trailer previews must survive an occluded window.
  app.commandLine.appendSwitch("disable-renderer-backgrounding");
  app.commandLine.appendSwitch("disable-background-timer-throttling");

  const appRoot = app.getAppPath();
  const engineBinary = resolveEngineBinary(process.env.CYNORA_ENGINE_BIN);
  // Packaged apps keep engine data (settings, torrents, logs) in the user data
  // dir: the app bundle is read-only and updates must not touch user data.
  const engineDataDir =
    process.env.CYNORA_ENGINE_DATA ??
    (app.isPackaged
      ? path.join(app.getPath("userData"), "engine")
      : path.join(appRoot, "engine", "data"));
  // Installed apps use Elementum's production port; dev keeps the test port so
  // a dev engine and the installed app can run side by side.
  const enginePort = process.env.CYNORA_ENGINE_PORT
    ? Number(process.env.CYNORA_ENGINE_PORT)
    : app.isPackaged
      ? PACKAGED_ENGINE_PORT
      : undefined;
  // Spawn mode seeds first-run engine settings on a fresh data dir.
  const firstRun =
    !process.env.CYNORA_ENGINE_URL && !existsSync(path.join(engineDataDir, "settings.json"));

  const engine = new EngineManager({
    // Connect mode (dev): point at an engine that is already running.
    origin: process.env.CYNORA_ENGINE_URL,
    // Spawn mode (default): bundled sidecar binary + isolated data dir.
    binaryPath: engineBinary,
    dataDir: engineDataDir,
    port: enginePort,
    firstRun,
  });

  let win: BrowserWindow | null = null;
  let capturesDone = 0;
  const captureDir = process.env.CYNORA_CAPTURE_DIR;
  const captureTarget = Number(process.env.CYNORA_CAPTURE_COUNT ?? "2");

  // The phone remote: one tiny server, one pairing page. The renderer is the
  // source of playback state; commands from phones go back the other way.
  const remote = new RemoteShare({
    onStatus: (status) => {
      if (win && !win.isDestroyed()) win.webContents.send("cynora:remote-status", status);
    },
    onCommand: (command) => {
      if (win && !win.isDestroyed()) win.webContents.send("cynora:remote-command", command);
    },
  });

  function createWindow(): void {
    win = new BrowserWindow({
      width: 1400,
      height: 880,
      minWidth: 1024,
      minHeight: 640,
      title: BRAND.name,
      backgroundColor: "#07080a",
      titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
      // Lights centered in the rail's controls band. macOS lays the buttons
      // out at a 23px pitch (~58px group): x 10 centers that group in the
      // 80px rail (margins ~11 both sides, so the three lights breathe),
      // y 24 keeps the buttons on the top bar's center line (60px bar,
      // center 30).
      trafficLightPosition: { x: 10, y: 24 },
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
    registerSettingsIpc();
    registerAppInfoIpc(engine);
    registerUpdatesIpc(() => win);
    ipcMain.handle("cynora:remote-start", () => remote.start());
    ipcMain.handle("cynora:remote-stop", () => remote.stop());
    ipcMain.handle("cynora:remote-get", () => remote.status);
    ipcMain.on("cynora:remote-state", (_event, state: unknown) => remote.pushState(state));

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

  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    // YouTube's embed player refuses to configure without an embedder
    // identity (it renders "Error 153"): the packaged app loads from
    // file://, which sends no Referer at all, so name the app on the bare
    // embed frame request. Requests the player itself makes once the frame
    // is up carry youtube-nocookie referrers, and dev's http origin sends
    // its own Referer - both are left untouched.
    session.defaultSession.webRequest.onBeforeSendHeaders(
      { urls: ["https://www.youtube-nocookie.com/embed/*"] },
      (details, callback) => {
        const requestHeaders = { ...details.requestHeaders };
        if (!requestHeaders.Referer && !requestHeaders.referer) {
          requestHeaders.Referer = "https://app.cynora.desktop/";
        }
        callback({ requestHeaders });
      },
    );

    registerIpc();
    createWindow();
    engine.onStatus((status) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send("cynora:engine-status", status);
      }
    });
    if (!process.env.CYNORA_ENGINE_URL) {
      // First run only: mint default engine settings with the bundled binary
      // before the engine starts (a no-op once settings.json exists).
      await seedEngineSettings(engineBinary, engineDataDir, enginePort ?? TEST_ENGINE_PORT);
    }
    void engine.start().catch((error: unknown) => {
      console.error("engine start failed:", error);
    });
    // Silent update check at most once a day; never blocks startup.
    maybeAutoCheck();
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
    // Wind-down order: the pairing server first, then the engine; the quit
    // is held until both have finished so nothing is left behind.
    event.preventDefault();
    void remote
      .stop()
      .catch(() => undefined)
      .then(() => engine.stop().catch(() => undefined))
      .then(() => {
        engineStopped = true;
        app.exit(0);
      });
  });
}
