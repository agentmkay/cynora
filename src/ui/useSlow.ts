import { useEffect, useState } from "react";

/**
 * True once `active` has held for `delayMs`. Splash gating for long fetches:
 * skeletons render immediately, the popcorn shows only when a load actually
 * takes a while (>300ms).
 */
export function useSlow(active: boolean, delayMs = 300): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = window.setTimeout(() => setSlow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);
  return slow;
}
