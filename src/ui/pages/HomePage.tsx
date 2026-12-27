import { useEffect, useRef } from "react";
import { CatalogSection } from "../components/CatalogSection";
import { useCatalog } from "../useCatalog";
import { captureMode, captureReady, waitForImages } from "../capture";

const LIMIT = 18;

export function HomePage() {
  const trending = useCatalog("trending", LIMIT);
  const popular = useCatalog("popular", LIMIT);
  const topRated = useCatalog("top_rated", LIMIT);

  const sections = [
    { key: "trending", title: "Trending now", catalog: trending },
    { key: "popular", title: "Popular this week", catalog: popular },
    { key: "top_rated", title: "All-time greats", catalog: topRated },
  ];

  // Screenshot mode: once the first catalog has real data, take the home shot.
  const firstLoaded = trending.items?.length ?? 0;
  const homeShotDone = useRef(false);
  useEffect(() => {
    if (captureMode && firstLoaded > 0 && !homeShotDone.current) {
      homeShotDone.current = true;
      void waitForImages().then(() => captureReady("home"));
    }
  }, [firstLoaded]);

  return (
    <div className="home">
      {sections.map(({ key, title, catalog }) => (
        <CatalogSection key={key} title={title} state={catalog} />
      ))}
    </div>
  );
}
