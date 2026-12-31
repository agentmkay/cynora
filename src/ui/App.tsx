import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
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
                  <Route
                    path="*"
                    element={
                      <div className="app-shell">
                        <Sidebar />
                        <div className="app-main">
                          <TopBar engine={engine} />
                          <main className="content">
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
                    }
                  />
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
