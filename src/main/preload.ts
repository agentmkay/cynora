// Preload bridge. The renderer never touches Node APIs; everything it needs
// from the main process goes through this narrow surface.

import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

const bridge = {
  platform: process.platform,
  getEngineStatus: () => ipcRenderer.invoke("cynora:engine-status"),
  onEngineStatus: (callback: (status: unknown) => void) => {
    const listener = (_event: IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on("cynora:engine-status", listener);
    return () => {
      ipcRenderer.removeListener("cynora:engine-status", listener);
    };
  },
  captureReady: (name: string) => ipcRenderer.send("cynora:capture-ready", name),
  profiles: {
    load: () => ipcRenderer.invoke("cynora:profiles-load"),
    save: (snapshot: unknown) => ipcRenderer.invoke("cynora:profiles-save", snapshot),
  },
  settings: {
    load: () => ipcRenderer.invoke("cynora:settings-load"),
    save: (settings: unknown) => ipcRenderer.invoke("cynora:settings-save", settings),
  },
  updates: {
    get: () => ipcRenderer.invoke("cynora:updates-get"),
    checkNow: () => ipcRenderer.invoke("cynora:updates-check-now"),
    setToken: (token: string | null) => ipcRenderer.invoke("cynora:updates-set-token", token),
    openReleases: () => ipcRenderer.invoke("cynora:updates-open-releases"),
    onStatus: (callback: (status: unknown) => void) => {
      const listener = (_event: IpcRendererEvent, status: unknown) => callback(status);
      ipcRenderer.on("cynora:updates-status", listener);
      return () => {
        ipcRenderer.removeListener("cynora:updates-status", listener);
      };
    },
  },
  remote: {
    get: () => ipcRenderer.invoke("cynora:remote-get"),
    start: () => ipcRenderer.invoke("cynora:remote-start"),
    stop: () => ipcRenderer.invoke("cynora:remote-stop"),
    sendState: (state: unknown) => ipcRenderer.send("cynora:remote-state", state),
    onStatus: (callback: (status: unknown) => void) => {
      const listener = (_event: IpcRendererEvent, status: unknown) => callback(status);
      ipcRenderer.on("cynora:remote-status", listener);
      return () => {
        ipcRenderer.removeListener("cynora:remote-status", listener);
      };
    },
    onCommand: (callback: (command: unknown) => void) => {
      const listener = (_event: IpcRendererEvent, command: unknown) => callback(command);
      ipcRenderer.on("cynora:remote-command", listener);
      return () => {
        ipcRenderer.removeListener("cynora:remote-command", listener);
      };
    },
  },
  getAppVersion: () => ipcRenderer.invoke("cynora:app-version"),
  getDevInfo: () => ipcRenderer.invoke("cynora:dev-info"),
  onCaptureNext: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on("cynora:capture-next", listener);
    return () => {
      ipcRenderer.removeListener("cynora:capture-next", listener);
    };
  },
};

contextBridge.exposeInMainWorld("cynora", bridge);
