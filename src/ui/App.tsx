import { useEffect, useRef } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { captureMode, dispatchCaptureSearch } from "./capture";
import { CaptureTour } from "./captureTour";
import { EngineGate } from "./components/EngineGate";
import { ProfileGate } from "./components/ProfileGate";
import { ShellUiEvents } from "./components/ShellUiEvents";
import { RemoteBridge } from "./remote/RemoteBridge";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { TitleCaptureFlow } from "./dev/titleFlow";
import { HomePage } from "./pages/HomePage";
import { GenresPage } from "./pages/GenresPage";
import { LibraryPage } from "./pages/LibraryPage";
import { StatsPage } from "./pages/StatsPage";
import { PersonPage } from "./pages/PersonPage";
import { ProfilesPage } from "./pages/ProfilesPage";
import { SettingsProvider } from "../store/appSettings";
import { ProfilesProvider } from "../store/profiles";
import { SettingsPage } from "./pages/SettingsPage";
import { TitlePage } from "./pages/TitlePage";
import { PlayerHost } from "./player/PlayerHost";
import { PlayerPage } from "./player/PlayerPage";
import type { EngineStatus } from "../engine/EngineManager";

/** Scroll depth (px) over which the top scrim reaches full strength on the
 * hero page: the bar is fully transparent at rest and shades in as she
 * scrolls, rather than snapping in at a threshold. */
const SCRIM_FADE_PX = 120;

/** The app shell: rail, floating top bar with its fading scrim, and the
 * routed page underneath. The scrim reads only what it needs (route and
 * scroll depth) and writes straight to the DOM, so scrolling never
 * re-renders the page tree. */
function Shell({ engine }: { engine: EngineStatus }) {
  const location = useLocation();
  const contentRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  // Only home has the full-bleed hero showcase. Every other page keeps its
  // padding under the floating bar and gets the scrim from the start, since
  // the bar floats over plain page background there.
  const isHeroRoute = location.pathname === "/";

  useEffect(() => {
    const content = contentRef.current;
    const scrim = scrimRef.current;
    if (!content || !scrim) return;
    const update = () => {
      const depth = isHeroRoute ? content.scrollTop / SCRIM_FADE_PX : 1;
      scrim.style.opacity = String(Math.max(0, Math.min(1, depth)));
    };
    update();
    content.addEventListener("scroll", update, { passive: true });
    return () => content.removeEventListener("scroll", update);
  }, [isHeroRoute]);

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">
        <TopBar engine={engine} />
        <div ref={scrimRef} className="topbar-scrim" aria-hidden />
        <main ref={contentRef} className={`content${isHeroRoute ? " content-hero" : ""}`}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/genres" element={<GenresPage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/stats" element={<StatsPage />} />
            <Route path="/person/:id" element={<PersonPage />} />
            <Route path="/settings" element={<SettingsPage engine={engine} />} />
            <Route path="/profile" element={<ProfilesPage />} />
            <Route path="/title/:type/:id" element={<TitlePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <TitleCaptureFlow />
        </main>
      </div>
    </div>
  );
}

export function App() {
  useEffect(() => {
    if (window.cynora?.platform === "darwin") {
      document.documentElement.classList.add("platform-darwin");
    }
  }, []);

  useEffect(() => {
    if (!captureMode) return;
    return window.cynora?.onCaptureNext(() => dispatchCaptureSearch());
  }, []);

  return (
    <HashRouter>
      <SettingsProvider>
        <ProfilesProvider>
        <CaptureTour />
        <ShellUiEvents />
        <RemoteBridge />
        <ProfileGate>
          <EngineGate>
            {(engine) => (
              <>
                <Routes>
                  {/* Full-screen route: renders outside the app shell on purpose.
                      It only opens the persistent player session; PlayerHost
                      below owns the video element. */}
                  <Route path="/player/:type/:id" element={<PlayerPage />} />
                  <Route path="*" element={<Shell engine={engine} />} />
                </Routes>
                {/* The player surface lives here, above the route tree, so the
                    video element survives navigation while popped out. */}
                <PlayerHost />
              </>
            )}
          </EngineGate>
        </ProfileGate>
        </ProfilesProvider>
      </SettingsProvider>
    </HashRouter>
  );
}
