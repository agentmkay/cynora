import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { UserRound } from "lucide-react";
import { captureMode, dispatchCaptureSearch } from "./capture";
import { EngineGate } from "./components/EngineGate";
import { Sidebar } from "./components/Sidebar";
import { StubPage } from "./components/StubPage";
import { TopBar } from "./components/TopBar";
import { TitleCaptureFlow } from "./dev/titleFlow";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { PersonPage } from "./pages/PersonPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TitlePage } from "./pages/TitlePage";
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
      <EngineGate>
        {(engine) => (
          <Routes>
            {/* Full-screen route: renders outside the app shell on purpose. */}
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
                        <Route path="/library" element={<LibraryPage />} />
                        <Route path="/person/:id" element={<PersonPage />} />
                        <Route path="/settings" element={<SettingsPage engine={engine} />} />
                        <Route
                          path="/profile"
                          element={
                            <StubPage
                              icon={<UserRound size={26} aria-hidden />}
                              title="Profiles"
                              lead="Local profiles arrive in wave two."
                              note="One shared profile is used meanwhile."
                            />
                          }
                        />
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
        )}
      </EngineGate>
    </HashRouter>
  );
}
