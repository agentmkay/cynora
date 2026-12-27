import { useEffect } from "react";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Clapperboard, UserRound } from "lucide-react";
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
                <TitleCaptureFlow />
              </main>
            </div>
          </div>
        )}
      </EngineGate>
    </HashRouter>
  );
}
