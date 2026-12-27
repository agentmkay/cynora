// Continue-watching: the read side of the progress store for the home row.
//
// Source resolution:
//   1. a registered progress store (the player seam's src/store/progress.ts,
//      see progressContract.ts) when one has registered;
//   2. otherwise the active profile's resumePoints in the profiles store,
//      which any seam can write through useProfiles().resumeUpsert.
//
// The row itself (max 12, newest first, dismissible) lives in
// ui/components/ContinueWatching.tsx; this hook is the data contract.

import { useEffect, useMemo, useState } from "react";
import { getRegisteredProgressStore, type ResumePoint } from "./progressContract";
import { useProfiles } from "./profiles";

export type ContinueWatchingSource = "progress-store" | "profiles-fallback" | "none";

export interface ContinueWatchingState {
  items: ResumePoint[];
  loading: boolean;
  source: ContinueWatchingSource;
  dismiss(id: string): void;
}

const MAX_ROW_ITEMS = 12;

function clampRow(points: ResumePoint[]): ResumePoint[] {
  return points
    .filter((point) => point.progress > 0.001 && point.progress < 0.999)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_ROW_ITEMS);
}

export function useContinueWatching(): ContinueWatchingState {
  const { activeProfile, resumeRemove } = useProfiles();
  const store = getRegisteredProgressStore();
  const [storeTick, setStoreTick] = useState(0);

  useEffect(() => {
    if (!store) return;
    return store.subscribe(() => setStoreTick((tick) => tick + 1));
  }, [store]);

  const loading = activeProfile === null;

  // storeTick re-runs the memo when the registered store notifies a change.
  const items = useMemo(
    () => {
      void storeTick;
      if (!activeProfile) return [];
      if (store) return clampRow(store.getResumePoints(activeProfile.id));
      return clampRow(activeProfile.resumePoints);
    },
    [store, activeProfile, storeTick],
  );

  return {
    items,
    loading,
    source: store ? "progress-store" : activeProfile ? "profiles-fallback" : "none",
    dismiss(id: string) {
      if (!activeProfile) return;
      if (store) store.dismissResumePoint(activeProfile.id, id);
      else resumeRemove(id);
    },
  };
}
