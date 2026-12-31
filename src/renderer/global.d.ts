import type { EngineStatus } from "../engine/EngineManager";
import type { UpdateStatus } from "../main/updateChecker";
import type { RemoteStatus } from "../main/remoteServer";
import type { RemoteCommand } from "../ui/remote/remoteBus";

declare global {
  interface Window {
    cynora?: {
      platform: string;
      getEngineStatus(): Promise<EngineStatus>;
      onEngineStatus(callback: (status: EngineStatus) => void): () => void;
      captureReady(name: string): void;
      onCaptureNext(callback: () => void): void;
      profiles?: {
        load(): Promise<unknown>;
        save(snapshot: unknown): Promise<boolean>;
      };
      settings?: {
        load(): Promise<unknown>;
        save(settings: unknown): Promise<boolean>;
      };
      updates?: {
        get(): Promise<UpdateStatus>;
        checkNow(): Promise<UpdateStatus>;
        setToken(token: string | null): Promise<UpdateStatus>;
        openReleases(): Promise<void>;
        onStatus(callback: (status: UpdateStatus) => void): () => void;
      };
      remote?: {
        get(): Promise<RemoteStatus>;
        start(): Promise<RemoteStatus>;
        stop(): Promise<RemoteStatus>;
        sendState(state: unknown): void;
        onStatus(callback: (status: RemoteStatus) => void): () => void;
        onCommand(callback: (command: RemoteCommand) => void): () => void;
      };
      getAppVersion(): Promise<string>;
      getDevInfo(): Promise<DevInfo>;
    };
  }

  interface DevInfo {
    appVersion: string;
    engine: EngineStatus;
    port: number | null;
    logPath: string | null;
    logTail: string[] | null;
  }
}

export {};
