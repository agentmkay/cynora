// App-wide (not per-profile) settings: developer mode and the accent theme.
// Stored in Electron userData via IPC; localStorage keeps the same code alive
// in a plain-browser preview. Unlike profiles, settings never gate the UI:
// defaults apply until the stored snapshot arrives, then they take over.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_ACCENT_ID,
  isValidHexColor,
  resolveAccent,
  accentRgbTriplet,
} from "../ui/theme/accents";

const LOCAL_KEY = "cynora.settings.v1";

/** Watch speed steps the player cycles through (and Settings > Playback offers). */
export const PLAYBACK_RATES = [0.5, 1, 1.25, 1.5, 2] as const;

export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export function isPlaybackRate(value: unknown): value is PlaybackRate {
  return typeof value === "number" && (PLAYBACK_RATES as readonly number[]).includes(value);
}

export interface AppSettings {
  version: 1;
  /** Reveals engine internals, the log viewer and the debug status pill. */
  developerMode: boolean;
  /** Accent preset id, or "custom" with customAccent set. */
  accentId: string;
  /** Hex color used when accentId is "custom". */
  customAccent: string | null;
  /** Settings > Playback: speed every new playback starts at (1x unless set). */
  playbackRate: PlaybackRate;
}

export function defaultSettings(): AppSettings {
  return {
    version: 1,
    developerMode: false,
    accentId: DEFAULT_ACCENT_ID,
    customAccent: null,
    playbackRate: 1,
  };
}

function parseSettings(value: unknown): AppSettings {
  if (typeof value !== "object" || value === null) return defaultSettings();
  const v = value as Record<string, unknown>;
  return {
    version: 1,
    developerMode: v.developerMode === true,
    accentId: typeof v.accentId === "string" && v.accentId ? v.accentId : DEFAULT_ACCENT_ID,
    customAccent:
      typeof v.customAccent === "string" && isValidHexColor(v.customAccent) ? v.customAccent : null,
    playbackRate: isPlaybackRate(v.playbackRate) ? v.playbackRate : 1,
  };
}

interface SettingsBridge {
  load(): Promise<AppSettings | null>;
  save(settings: AppSettings): Promise<boolean>;
}

function electronBridge(): SettingsBridge | null {
  const bridge = window.cynora?.settings;
  if (!bridge) return null;
  return {
    load: async () => parseSettings(await bridge.load()),
    save: (settings) => bridge.save(settings),
  };
}

function localBridge(): SettingsBridge {
  return {
    load: async () => {
      try {
        const text = localStorage.getItem(LOCAL_KEY);
        return text ? parseSettings(JSON.parse(text)) : null;
      } catch {
        return null;
      }
    },
    save: async (settings) => {
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(settings));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export interface AppSettingsStore {
  settings: AppSettings;
  /** False until the stored snapshot has been read and applied. */
  loaded: boolean;
  update(patch: Partial<Omit<AppSettings, "version">>): void;
}

const SettingsContext = createContext<AppSettingsStore | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const bridge = electronBridge() ?? localBridge();
    let cancelled = false;
    void bridge
      .load()
      .then((stored) => {
        if (!cancelled) {
          if (stored) setSettings(stored);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<Omit<AppSettings, "version">>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      const bridge = electronBridge() ?? localBridge();
      void bridge.save(next).catch((cause: unknown) => {
        console.error("[settings] save failed:", cause);
      });
      return next;
    });
  }, []);

  // Accent theme applies live: CSS custom properties on the root element.
  const accent = useMemo(
    () => resolveAccent(settings.accentId, settings.customAccent),
    [settings.accentId, settings.customAccent],
  );
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--accent", accent.accent);
    root.style.setProperty("--accent-hover", accent.hover);
    root.style.setProperty("--accent-ink", accent.ink);
    root.style.setProperty("--accent-rgb", accentRgbTriplet(accent.accent));
  }, [accent]);

  const store = useMemo<AppSettingsStore>(() => ({ settings, loaded, update }), [settings, loaded, update]);
  return <SettingsContext.Provider value={store}>{children}</SettingsContext.Provider>;
}

export function useAppSettings(): AppSettingsStore {
  const store = useContext(SettingsContext);
  if (!store) throw new Error("useAppSettings must be used inside <SettingsProvider>");
  return store;
}

/** Just the developer-mode flag, for components deep in the tree. */
export function useDeveloperMode(): boolean {
  return useAppSettings().settings.developerMode;
}
