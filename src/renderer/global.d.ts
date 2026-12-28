import type { EngineStatus } from "../engine/EngineManager";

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
      getAppVersion(): Promise<string>;
      getBrandLogo(): Promise<string | null>;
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
