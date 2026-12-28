import { PosterCard } from "./PosterCard";
import { ScrollRow } from "./ScrollRow";
import { Splash } from "./Splash";
import { useSlow } from "../useSlow";
import type { CatalogState } from "../useCatalog";

export function CatalogSection({ title, state }: { title: string; state: CatalogState }) {
  // Splash only when a load actually drags on; skeletons cover the quick case.
  const slow = useSlow(state.loading && !state.items);

  return (
    <section className="section">
      <div className="section-head">
        <h2 className="section-title">{title}</h2>
        {state.items?.length ? <span className="section-count">{state.items.length}</span> : null}
      </div>
      {state.loading ? (
        !state.items && slow ? (
          <div className="section-splash">
            <Splash variant="inline" size={92} label="Popping something good…" />
          </div>
        ) : (
          <div className="poster-grid" aria-hidden>
            {Array.from({ length: 9 }, (_, index) => (
              <div key={index} className="skeleton-card">
                <div className="skeleton-poster" />
                <div className="skeleton-caption" />
              </div>
            ))}
          </div>
        )
      ) : state.error ? (
        <div className="section-error">
          <span>{state.error}</span>
          <button type="button" className="btn-ghost" onClick={state.retry}>
            Try again
          </button>
        </div>
      ) : (state.items?.length ?? 0) === 0 ? (
        <div className="section-empty">Nothing here right now — check back soon.</div>
      ) : (
        <ScrollRow ariaLabel={title}>
          {state.items?.map((item) => (
            <PosterCard key={`${item.type}-${item.tmdb_id}`} item={item} rail quickInfo />
          ))}
        </ScrollRow>
      )}
    </section>
  );
}
