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
    };
  }
}

export {};
