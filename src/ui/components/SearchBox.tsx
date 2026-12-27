import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search, X } from "lucide-react";
import { searchMovies, searchShows } from "../../api/endpoints";
import type { MediaItem } from "../../api/types";
import { captureMode, captureReady, waitForImages } from "../capture";

const DEBOUNCE_MS = 250;
const MAX_RESULTS = 8;
const MIN_QUERY_LENGTH = 2;

export function SearchBox() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const captureSearchDone = useRef(false);

  // The sidebar search button focuses this field.
  useEffect(() => {
    const focus = () => inputRef.current?.focus();
    window.addEventListener("cynora:focus-search", focus);
    return () => window.removeEventListener("cynora:focus-search", focus);
  }, []);

  // Screenshot mode: fill the dropdown with live results on request.
  useEffect(() => {
    if (!captureMode) return;
    const fill = () => {
      setQuery("dune");
      inputRef.current?.focus();
    };
    window.addEventListener("cynora:capture-search", fill);
    return () => window.removeEventListener("cynora:capture-search", fill);
  }, []);

  // A click outside closes the dropdown.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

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
        const merged = [
          ...(movies.status === "fulfilled" ? movies.value.items : []),
          ...(shows.status === "fulfilled" ? shows.value.items : []),
        ].slice(0, MAX_RESULTS);
        setResults(merged);
        setActive(0);
        setLoading(false);
        if (captureMode) {
          console.log(
            `[search] merged=${merged.length} query=${query} done=${captureSearchDone.current}`,
          );
        }
        if (
          captureMode &&
          query === "dune" &&
          merged.length > 0 &&
          !captureSearchDone.current
        ) {
          captureSearchDone.current = true;
          void waitForImages()
            .then(() => {
              console.log("[search] images settled, sending capture-ready");
              captureReady("search");
              // Hand the screen back clean: the capture tour keeps walking.
              setQuery("");
              setOpen(false);
              inputRef.current?.blur();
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
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const showPanel =
    open && (loading || results.length > 0 || query.trim().length >= MIN_QUERY_LENGTH);

  return (
    <div ref={rootRef} className={`searchbox${showPanel ? " open" : ""}`}>
      <Search size={16} className="searchbox-icon" aria-hidden />
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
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
      {showPanel && (
        <div className="searchbox-panel" id="cynora-search-results" role="listbox">
          {loading && results.length === 0 && <div className="searchbox-note">Searching</div>}
          {!loading && results.length === 0 && <div className="searchbox-note">No matches</div>}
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
        </div>
      )}
    </div>
  );
}
