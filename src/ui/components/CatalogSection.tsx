import { PosterCard } from "./PosterCard";
import type { CatalogState } from "../useCatalog";

export function CatalogSection({ title, state }: { title: string; state: CatalogState }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        {state.items ? <span className="section-count">{state.items.length}</span> : null}
      </div>
      {state.loading ? (
        <div className="poster-grid" aria-hidden>
          {Array.from({ length: 9 }, (_, index) => (
            <div key={index} className="skeleton-card">
              <div className="skeleton-poster" />
              <div className="skeleton-caption" />
            </div>
          ))}
        </div>
      ) : state.error ? (
        <div className="section-error">
          <span>{state.error}</span>
          <button type="button" className="btn-ghost" onClick={state.retry}>
            Try again
          </button>
        </div>
      ) : (
        <div className="poster-grid">
          {state.items?.map((item) => (
            <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}
