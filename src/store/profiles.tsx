// Typed local-profile store for the renderer.
//
// Profiles are phase-1 local accounts (on-device, like the profiles in the
// big streaming apps): each owns its own watchlist and resume points. The
// Electron userData via IPC; in a plain-browser preview it falls back to
// localStorage so the same code runs without the Electron bridge.
//
// The active profile id is exposed app-wide through <ProfilesProvider>:
// useProfiles() for the full store, useActiveProfile() for just the record.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MediaType } from "../api/types";
import type { ResumePoint } from "./progressContract";
import { clearProfileProgress, clearProfileWatched } from "./progress";
import { clearProfileSessions } from "./watchSessions";
import {
  DEFAULT_AVATAR,
  MAX_NAME_LENGTH,
  emptySnapshot,
  isAvatarId,
  newProfileId,
  normalizeName,
  parseSnapshot,
  type AvatarId,
  type ProfileRecord,
  type ProfilesSnapshot,
  type WatchlistEntry,
} from "./profilesTypes";

const LOCAL_KEY = "cynora.profiles.v1";

interface ProfilesBridge {
  load(): Promise<ProfilesSnapshot | null>;
  save(snapshot: ProfilesSnapshot): Promise<boolean>;
}

function electronBridge(): ProfilesBridge | null {
  const bridge = window.cynora?.profiles;
  if (!bridge) return null;
  return {
    load: async () => parseSnapshot(await bridge.load()),
    save: (snapshot) => bridge.save(snapshot),
  };
}

function localBridge(): ProfilesBridge {
  return {
    load: async () => {
      try {
        const text = localStorage.getItem(LOCAL_KEY);
        return text ? parseSnapshot(JSON.parse(text)) : null;
      } catch {
        return null;
      }
    },
    save: async (snapshot) => {
      try {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(snapshot));
        return true;
      } catch {
        return false;
      }
    },
  };
}

export interface ProfilesStore {
  /** null while the snapshot is still loading. */
  snapshot: ProfilesSnapshot | null;
  profiles: ProfileRecord[];
  activeProfile: ProfileRecord | null;
  createProfile(input: {
    name: string;
    avatarId: AvatarId;
    /** Optional initial content (capture tour seeding). */
    watchlist?: WatchlistEntry[];
    resumePoints?: ResumePoint[];
  }): ProfileRecord | null;
  renameProfile(id: string, name: string): void;
  setProfileAvatar(id: string, avatarId: AvatarId): void;
  removeProfile(id: string): void;
  /** null puts the app back on the profile picker. */
  setActiveProfile(id: string | null): void;
  /** Watchlist of the active profile. */
  watchlistAdd(entry: Omit<WatchlistEntry, "addedAt">): void;
  watchlistRemove(type: MediaType, tmdbId: number): void;
  watchlistHas(type: MediaType, tmdbId: number): boolean;
  /** Player seam write path (until a dedicated progress store registers). */
  resumeUpsert(point: ResumePoint): void;
  resumeRemove(id: string): void;
  /** Settings > Playback: the per-profile auto-play next episode switch. */
  setAutoPlayNext(id: string, value: boolean): void;
  /** Clear watch history: drops every resume point of the active profile. */
  resumeClear(): void;
  /** Dev/capture helper: wipe every profile (used by the capture tour reset). */
  resetAll(): void;
}

const ProfilesContext = createContext<ProfilesStore | null>(null);

export function ProfilesProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<ProfilesSnapshot | null>(null);

  useEffect(() => {
    const bridge = electronBridge() ?? localBridge();
    let cancelled = false;
    void bridge.load().then((loaded) => {
      if (!cancelled) setSnapshot(loaded ?? emptySnapshot());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((next: ProfilesSnapshot) => {
    const bridge = electronBridge() ?? localBridge();
    void bridge
      .save(next)
      .then((ok) => {
        if (!ok) console.error("[profiles] save rejected - snapshot shape invalid");
      })
      .catch((cause: unknown) => {
        console.error("[profiles] save failed:", cause);
      });
  }, []);

  const mutate = useCallback(
    (update: (current: ProfilesSnapshot) => ProfilesSnapshot) => {
      setSnapshot((current) => {
        if (!current) return current;
        const next = update(current);
        if (next !== current) persist(next);
        return next;
      });
    },
    [persist],
  );

  const createProfile = useCallback(
    (input: {
      name: string;
      avatarId: AvatarId;
      watchlist?: WatchlistEntry[];
      resumePoints?: ResumePoint[];
    }): ProfileRecord | null => {
      const name = normalizeName(input.name);
      if (!name) return null;
      const profile: ProfileRecord = {
        id: newProfileId(),
        name,
        avatarId: isAvatarId(input.avatarId) ? input.avatarId : DEFAULT_AVATAR,
        createdAt: Date.now(),
        watchlist: Array.isArray(input.watchlist) ? input.watchlist.slice(0, 200) : [],
        resumePoints: Array.isArray(input.resumePoints) ? input.resumePoints.slice(0, 60) : [],
        autoPlayNext: true,
      };
      mutate((current) => ({
        ...current,
        // The first profile ever created becomes active right away.
        activeProfileId: current.activeProfileId ?? profile.id,
        profiles: [...current.profiles, profile],
      }));
      return profile;
    },
    [mutate],
  );

  const renameProfile = useCallback(
    (id: string, name: string) => {
      const clean = normalizeName(name);
      if (!clean) return;
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) =>
          profile.id === id ? { ...profile, name: clean } : profile,
        ),
      }));
    },
    [mutate],
  );

  const setProfileAvatar = useCallback(
    (id: string, avatarId: AvatarId) => {
      if (!isAvatarId(avatarId)) return;
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) =>
          profile.id === id ? { ...profile, avatarId } : profile,
        ),
      }));
    },
    [mutate],
  );

  const removeProfile = useCallback(
    (id: string) => {
      // Side effects stay outside the state updater (StrictMode double-invokes
      // updaters): drop the profile's playback data so nothing is orphaned.
      if (!snapshot?.profiles.some((profile) => profile.id === id)) return;
      clearProfileProgress(id);
      clearProfileWatched(id);
      clearProfileSessions(id);
      mutate((current) => {
        const remaining = current.profiles.filter((profile) => profile.id !== id);
        if (remaining.length === current.profiles.length) return current;
        const activeProfileId =
          current.activeProfileId === id ? (remaining[0]?.id ?? null) : current.activeProfileId;
        return { ...current, activeProfileId, profiles: remaining };
      });
    },
    [mutate, snapshot],
  );

  const setActiveProfile = useCallback(
    (id: string | null) => {
      mutate((current) => {
        if (id !== null && !current.profiles.some((profile) => profile.id === id)) return current;
        if (current.activeProfileId === id) return current;
        return { ...current, activeProfileId: id };
      });
    },
    [mutate],
  );

  const watchlistAdd = useCallback(
    (entry: Omit<WatchlistEntry, "addedAt">) => {
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) => {
          if (profile.id !== current.activeProfileId) return profile;
          if (profile.watchlist.some((item) => item.type === entry.type && item.tmdbId === entry.tmdbId)) {
            return profile;
          }
          return {
            ...profile,
            watchlist: [{ ...entry, addedAt: Date.now() }, ...profile.watchlist].slice(0, 200),
          };
        }),
      }));
    },
    [mutate],
  );

  const watchlistRemove = useCallback(
    (type: MediaType, tmdbId: number) => {
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) =>
          profile.id === current.activeProfileId
            ? {
                ...profile,
                watchlist: profile.watchlist.filter(
                  (item) => !(item.type === type && item.tmdbId === tmdbId),
                ),
              }
            : profile,
        ),
      }));
    },
    [mutate],
  );

  const watchlistHas = useCallback(
    (type: MediaType, tmdbId: number): boolean => {
      const active = snapshot?.profiles.find((profile) => profile.id === snapshot.activeProfileId);
      return Boolean(active?.watchlist.some((item) => item.type === type && item.tmdbId === tmdbId));
    },
    [snapshot],
  );

  const resumeUpsert = useCallback(
    (point: ResumePoint) => {
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) => {
          if (profile.id !== current.activeProfileId) return profile;
          const rest = profile.resumePoints.filter((item) => item.id !== point.id);
          return { ...profile, resumePoints: [point, ...rest].slice(0, 60) };
        }),
      }));
    },
    [mutate],
  );

  const resumeRemove = useCallback(
    (id: string) => {
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) =>
          profile.id === current.activeProfileId
            ? { ...profile, resumePoints: profile.resumePoints.filter((item) => item.id !== id) }
            : profile,
        ),
      }));
    },
    [mutate],
  );

  const setAutoPlayNext = useCallback(
    (id: string, value: boolean) => {
      mutate((current) => ({
        ...current,
        profiles: current.profiles.map((profile) =>
          profile.id === id ? { ...profile, autoPlayNext: value } : profile,
        ),
      }));
    },
    [mutate],
  );

  const resumeClear = useCallback(() => {
    mutate((current) => ({
      ...current,
      profiles: current.profiles.map((profile) =>
        profile.id === current.activeProfileId ? { ...profile, resumePoints: [] } : profile,
      ),
    }));
  }, [mutate]);

  const resetAll = useCallback(() => {
    mutate(() => emptySnapshot());
  }, [mutate]);

  const store = useMemo<ProfilesStore>(() => {
    const activeProfile =
      snapshot?.profiles.find((profile) => profile.id === snapshot.activeProfileId) ?? null;
    return {
      snapshot,
      profiles: snapshot?.profiles ?? [],
      activeProfile,
      createProfile,
      renameProfile,
      setProfileAvatar,
      removeProfile,
      setActiveProfile,
      watchlistAdd,
      watchlistRemove,
      watchlistHas,
      resumeUpsert,
      resumeRemove,
      setAutoPlayNext,
      resumeClear,
      resetAll,
    };
  }, [
    snapshot,
    createProfile,
    renameProfile,
    setProfileAvatar,
    removeProfile,
    setActiveProfile,
    watchlistAdd,
    watchlistRemove,
    watchlistHas,
    resumeUpsert,
    resumeRemove,
    setAutoPlayNext,
    resumeClear,
    resetAll,
  ]);

  return <ProfilesContext.Provider value={store}>{children}</ProfilesContext.Provider>;
}

export function useProfiles(): ProfilesStore {
  const store = useContext(ProfilesContext);
  if (!store) throw new Error("useProfiles must be used inside <ProfilesProvider>");
  return store;
}

export function useActiveProfile(): ProfileRecord | null {
  return useProfiles().activeProfile;
}

export { MAX_NAME_LENGTH };
