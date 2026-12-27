import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Clapperboard } from "lucide-react";
import { captureMode, dispatchCaptureSearch } from "./capture";
import { CaptureTour } from "./captureTour";
import { EngineGate } from "./components/EngineGate";
import { ProfileGate } from "./components/ProfileGate";
import { Sidebar } from "./components/Sidebar";
import { StubPage } from "./components/StubPage";
import { TopBar } from "./components/TopBar";
import { ProfilesProvider } from "../store/profiles";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { ProfilesPage } from "./pages/ProfilesPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TitlePage } from "./pages/TitlePage";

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
      <ProfilesProvider>
        <CaptureTour />
        <ProfileGate>
          <EngineGate>
            {(engine) => (
              <div className="app-shell">
                <Sidebar />
                <div className="app-main">
                  <TopBar engine={engine} />
                  <main className="content">
                    <Routes>
                      <Route path="/" element={<HomePage />} />
                      <Route path="/library" element={<LibraryPage />} />
                      <Route path="/settings" element={<SettingsPage engine={engine} />} />
                      <Route path="/profile" element={<ProfilesPage />} />
                      <Route path="/title/:type/:id" element={<TitlePage />} />
                      <Route
                        path="/player/:type/:id"
                        element={
                          <StubPage
                            icon={<Clapperboard size={26} aria-hidden />}
                            title="Player"
                            lead="The player arrives in wave two."
                            note="Playback sessions, signed stream links, resume points and progress reporting are already typed in src/api/endpoints.ts."
                          />
                        }
                      />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </main>
                </div>
              </div>
            )}
          </EngineGate>
        </ProfileGate>
      </ProfilesProvider>
    </HashRouter>
  );
}
