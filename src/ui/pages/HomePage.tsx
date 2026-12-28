import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { HeroBanner } from "../components/HeroBanner";
import { CatalogSection } from "../components/CatalogSection";
import { ContinueWatchingSection } from "../components/ContinueWatching";
import { MyListSection } from "../components/MyListSection";
import { Splash } from "../components/Splash";
import { useCatalog } from "../useCatalog";
import { useSlow } from "../useSlow";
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
    { key: "popular", title: "Popular this week", catalog: popular },
    { key: "top_rated", title: "All-time greats", catalog: topRated },
  ];

  // The gate guarantees the profile snapshot is loaded before home mounts, so
  // the continue-watching row is either populated or legitimately absent here.
  const firstLoaded = trending.items?.length ?? 0;
  const heroSlow = useSlow(!trending.items && trending.loading && !trending.error);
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
      {trending.items ? (
        <HeroBanner items={trending.items} />
      ) : trending.loading ? (
        heroSlow ? (
          <div className="hero-splash">
            <Splash variant="inline" size={110} label="Setting the stage…" />
          </div>
        ) : (
          <div className="skeleton-hero" aria-hidden />
        )
      ) : null}
      {trending.error ? (
        <div className="section-error">
          <span>{trending.error}</span>
          <button type="button" className="btn-ghost" onClick={trending.retry}>
            Try again
          </button>
        </div>
      ) : null}
      <ContinueWatchingSection />
      {/* My List sits just under the hero / continue-watching band, before
          the engine catalog rails. Renders nothing while the list is empty. */}
      <MyListSection />
      {sections.map(({ key, title, catalog }) => (
        <CatalogSection key={key} title={title} state={catalog} />
      ))}
    </div>
  );
}
