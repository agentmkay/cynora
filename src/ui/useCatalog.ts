import { useCallback, useEffect, useState } from "react";
import { listMovies } from "../api/endpoints";
import type { MediaItem, MovieListName } from "../api/types";

export interface CatalogState {
  items: MediaItem[] | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

export function useCatalog(list: MovieListName, limit = 18): CatalogState {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    listMovies(list, { limit, signal: controller.signal })
      .then((page) => {
        setItems(page.items);
        setError(null);
        setLoading(false);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setItems(null);
        setError(cause instanceof Error ? cause.message : String(cause));
        setLoading(false);
      });
    return () => controller.abort();
  }, [list, limit, attempt]);

  return { items, error, loading, retry };
}
