import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Horizontal scroll row with hover arrows, for cast avatars and poster rails.
 * Arrows appear only while the row can actually scroll that direction.
 */
export function ScrollRow({ children, ariaLabel }: { children: ReactNode; ariaLabel: string }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const update = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setCanLeft(row.scrollLeft > 4);
    setCanRight(row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
  }, []);

  useEffect(() => {
    update();
    const row = rowRef.current;
    if (!row) return;
    const observer = new ResizeObserver(update);
    observer.observe(row);
    return () => observer.disconnect();
  }, [update]);

  const nudge = (direction: -1 | 1) => {
    const row = rowRef.current;
    if (!row) return;
    row.scrollBy({ left: direction * Math.max(row.clientWidth * 0.75, 320), behavior: "smooth" });
  };

  return (
    <div className={`scroll-row${canLeft ? " can-left" : ""}${canRight ? " can-right" : ""}`}>
      <div ref={rowRef} className="scroll-row-track" role="list" aria-label={ariaLabel} onScroll={update}>
        {children}
      </div>
      {canLeft && (
        <button type="button" className="scroll-row-arrow left" aria-label="Scroll back" onClick={() => nudge(-1)}>
          <ChevronLeft size={18} aria-hidden />
        </button>
      )}
      {canRight && (
        <button type="button" className="scroll-row-arrow right" aria-label="Scroll forward" onClick={() => nudge(1)}>
          <ChevronRight size={18} aria-hidden />
        </button>
      )}
    </div>
  );
}
