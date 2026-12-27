import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { CatalogSection } from "../components/CatalogSection";
import { ContinueWatchingSection } from "../components/ContinueWatching";
import { useCatalog } from "../useCatalog";
import { captureMode, captureReadyOnce, waitForImages } from "../capture";

const LIMIT = 18;

export function HomePage() {
  const trending = useCatalog("trending", LIMIT);
  const popular = useCatalog("popular", LIMIT);
  const topRated = useCatalog("top_rated", LIMIT);

  // Screenshot mode: once the first catalog has real data, take the home shot.
  // The shot name can be overridden (/?shot=home-b) so the capture tour can
  // take a second home, e.g. under a different profile.
  const [searchParams] = useSearchParams();
  const shotName = searchParams.get("shot") ?? "home";

  const sections = [
    { key: "trending", title: "Trending now", catalog: trending },
    { key: "popular", title: "Popular this week", catalog: popular },
    { key: "top_rated", title: "All-time greats", catalog: topRated },
  ];

  // The gate guarantees the profile snapshot is loaded before home mounts, so
  // the continue-watching row is either populated or legitimately absent here.
  const firstLoaded = trending.items?.length ?? 0;
  const alive = useRef(true);
  useEffect(() => {
    // Re-arm on every effect run: StrictMode's simulated cleanup during the
    // dev double-invoke must not leave the flag false while mounted.
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const homeShotDone = useRef(false);
  useEffect(() => {
    if (captureMode && firstLoaded > 0 && !homeShotDone.current) {
      homeShotDone.current = true;
      void waitForImages().then(() => {
        // The capture tour can navigate away (profile reset) mid-flight; only
        // a page still on screen may take its shot.
        if (alive.current) captureReadyOnce(shotName);
      });
    }
  }, [firstLoaded, shotName]);

  return (
    <div className="home">
      <ContinueWatchingSection />
      {sections.map(({ key, title, catalog }) => (
        <CatalogSection key={key} title={title} state={catalog} />
      ))}
    </div>
  );
}
