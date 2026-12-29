import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { Search, X } from "lucide-react";
import { searchMovies, searchShows } from "../../api/endpoints";
import type { MediaItem } from "../../api/types";
import { captureMode, captureReady, waitForImages } from "../capture";

const DEBOUNCE_MS = 250;
const MAX_RESULTS = 8;
const MIN_QUERY_LENGTH = 2;

/** Top-right search: a collapsed icon that expands into a search field,
 * focused with "/" from anywhere outside the player and text fields. */
export function SearchBox() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusOnExpand = useRef(false);
  const blurTimer = useRef<number | undefined>(undefined);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const captureSearchDone = useRef(false);

  const expand = (focus = true) => {
    if (focus) {
      const mounted = inputRef.current;
      if (mounted) {
        // Already expanded (e.g. "/" pressed again while blurred): focus now.
        mounted.focus();
        if (mounted.value) mounted.select();
      } else {
        // Fresh mount: focus once the input actually exists (below).
        focusOnExpand.current = true;
      }
    }
    setExpanded(true);
  };

  // The input mounts with `expanded`; a focus() call in the keydown/click
  // handler would run against the not-yet-committed tree and silently miss.
  // Focus (and select any existing text) on the commit instead.
  useEffect(() => {
    if (!expanded || !focusOnExpand.current) return;
    focusOnExpand.current = false;
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    if (input.value) input.select();
  }, [expanded]);

  const collapse = () => {
    setQuery("");
    setOpen(false);
    setExpanded(false);
  };

  // "/" opens search from anywhere (except text fields and with modifiers).
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const origin = event.target as HTMLElement | null;
      if (
        origin &&
        (origin.tagName === "INPUT" || origin.tagName === "TEXTAREA" || origin.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      expand();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Screenshot mode: fill the dropdown with live results on request.
  useEffect(() => {
    if (!captureMode) return;
    const fill = () => {
      setQuery("dune");
      setOpen(true);
      expand();
    };
    window.addEventListener("cynora:capture-search", fill);
    return () => window.removeEventListener("cynora:capture-search", fill);
  }, []);

  // A click outside closes the dropdown (and collapses when empty). The
  // results panel is portaled to body, so it counts as "inside" too.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
      if (!query.trim()) setExpanded(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.clearTimeout(blurTimer.current);
    };
  }, [query]);

  // Debounced, aborted search. The engine handles one media type per call, so
  // a films call and a series call run together and merge.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setResults([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      void Promise.allSettled([
        searchMovies(trimmed, { limit: 10, signal: controller.signal }),
        searchShows(trimmed, { limit: 10, signal: controller.signal }),
      ]).then(([movies, shows]) => {
        if (controller.signal.aborted) return;
        // Interleave the two relevance-ordered lists (films first) instead of
        // concatenating: with films concatenated in front, the cap always ate
        // the series results for any query with ten film matches ("friends"
        // never surfaced Friends). Round-robin keeps each list's own order
        // and gives both kinds slots in the dropdown.
        const filmItems = movies.status === "fulfilled" ? movies.value.items : [];
        const showItems = shows.status === "fulfilled" ? shows.value.items : [];
        const merged: typeof filmItems = [];
        for (let i = 0; i < Math.max(filmItems.length, showItems.length); i += 1) {
          const film = filmItems[i];
          const show = showItems[i];
          if (film) merged.push(film);
          if (show) merged.push(show);
        }
        setResults(merged.slice(0, MAX_RESULTS));
        setActive(0);
        setLoading(false);
        if (
          captureMode &&
          query === "dune" &&
          merged.length > 0 &&
          !captureSearchDone.current
        ) {
          captureSearchDone.current = true;
          void waitForImages()
            .then(() => {
              captureReady("search");
              // Hand the screen back clean: the capture tour keeps walking.
              collapse();
            })
            .catch((error: unknown) => {
              console.error("[search] waitForImages failed:", error);
              captureReady("search");
            });
        }
      });
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const go = (item: MediaItem) => {
    setOpen(false);
    setQuery("");
    setExpanded(false);
    navigate(`/title/${item.type}/${item.tmdb_id}`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      const item = results[active];
      if (open && item) go(item);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      if (query) {
        setQuery("");
        inputRef.current?.focus();
      } else {
        setOpen(false);
        setExpanded(false);
        inputRef.current?.blur();
      }
    }
  };

  const showPanel =
    open && (loading || results.length > 0 || query.trim().length >= MIN_QUERY_LENGTH);

  // The panel is portaled to body so no ancestor stacking context (the top
  // bar's backdrop-filter) can bury it; anchor it under the field.
  const panelPos = (() => {
    const root = rootRef.current;
    if (!root || !showPanel) return null;
    const r = root.getBoundingClientRect();
    return { top: Math.round(r.bottom + 10), right: Math.round(window.innerWidth - r.right) };
  })();

  return (
    <div ref={rootRef} className={`searchbox${expanded ? " expanded" : ""}`}>
      {!expanded && (
        <button
          type="button"
          className="searchbox-toggle"
          aria-label="Search films and shows (press /)"
          title="Search  ( / )"
          onClick={() => expand()}
        >
          <Search size={18} aria-hidden />
        </button>
      )}
      {expanded && (
        <div className="searchbox-field">
          <Search size={16} className="searchbox-icon" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => {
              // Let in-panel clicks land before collapsing an empty search.
              blurTimer.current = window.setTimeout(() => {
                setOpen(false);
                if (!query.trim()) setExpanded(false);
              }, 160);
            }}
            onKeyDown={onKeyDown}
            placeholder="Search films and shows"
            aria-label="Search films and shows"
            role="combobox"
            aria-expanded={showPanel}
            aria-controls="cynora-search-results"
            autoComplete="off"
            spellCheck={false}
          />
          {query.length > 0 && (
            <button
              type="button"
              className="searchbox-clear"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <X size={14} aria-hidden />
            </button>
          )}
        </div>
      )}
      {showPanel &&
        panelPos &&
        createPortal(
          <div
            ref={panelRef}
            className="searchbox-panel"
            style={{ top: panelPos.top, right: panelPos.right }}
            id="cynora-search-results"
            role="listbox"
          >
            {loading && results.length === 0 && <div className="searchbox-note">Searching…</div>}
            {!loading && results.length === 0 && (
              <div className="searchbox-note">
                No matches for &ldquo;{query.trim()}&rdquo;
              </div>
            )}
            {results.map((item, index) => (
              <button
                key={`${item.type}-${item.tmdb_id}`}
                type="button"
                role="option"
                aria-selected={index === active}
                className={`searchbox-item${index === active ? " active" : ""}`}
                onMouseEnter={() => setActive(index)}
                onClick={() => go(item)}
              >
                <span className="searchbox-thumb">
                  {item.poster ? <img src={item.poster} alt="" loading="lazy" /> : null}
                </span>
                <span className="searchbox-text">
                  <span className="searchbox-title">{item.title}</span>
                  <span className="searchbox-sub">
                    {[item.year, item.genres[0]].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="searchbox-kind">{item.type === "movie" ? "Film" : "Series"}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
