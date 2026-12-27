import { useEffect, useState } from "react";
import { listLibraryMovies } from "../../api/endpoints";
import type { MediaItem } from "../../api/types";
import { PosterCard } from "../components/PosterCard";

export function LibraryPage() {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listLibraryMovies({ limit: 24, signal: controller.signal })
      .then((page) => {
        setItems(page.items);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => controller.abort();
  }, []);

  if (items === null && error === null) {
    return (
      <div className="poster-grid" aria-hidden>
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="skeleton-card">
            <div className="skeleton-poster" />
            <div className="skeleton-caption" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return <div className="page-note">The library could not be read. {error}</div>;
  }

  if (items !== null && items.length === 0) {
    return (
      <div className="empty">
        <h2 className="empty-title">Nothing saved yet</h2>
        <p className="empty-copy">Films and shows you add to the library will live here.</p>
        <p className="empty-note">Library management is a wave two seam.</p>
      </div>
    );
  }

  return (
    <div className="poster-grid">
      {items?.map((item) => (
        <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} />
      ))}
    </div>
  );
}
