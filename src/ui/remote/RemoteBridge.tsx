// Mounted once inside the app shell: keeps the main process fed with the
// newest playback snapshot while phones are connected and routes phone
// commands into the registered handler (the player). The remote is a
// passenger: nothing here re-renders the app, and the 500ms snapshot is a
// plain read of refs.

import { useEffect, useMemo, useRef, useState } from "react";
import { useAppSettings } from "../../store/appSettings";
import { resolveAccent } from "../theme/accents";
import {
  currentRemoteState,
  dispatchRemoteCommand,
  type RemotePlaybackState,
} from "./remoteBus";

export function RemoteBridge() {
  const { settings } = useAppSettings();
  const accent = useMemo(
    () => resolveAccent(settings.accentId, settings.customAccent).accent,
    [settings.accentId, settings.customAccent],
  );
  const accentRef = useRef(accent);
  accentRef.current = accent;
  const statusRef = useRef<{ running: boolean; clients: number } | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const bridge = window.cynora?.remote;
    if (!bridge) return;
    const offStatus = bridge.onStatus((status) => {
      statusRef.current = { running: status.running, clients: status.clients };
      setTick((tick) => tick + 1);
    });
    const offCommand = bridge.onCommand((command) => dispatchRemoteCommand(command));
    void bridge.get().then((status) => {
      statusRef.current = { running: status.running, clients: status.clients };
      setTick((tick) => tick + 1);
    });
    // Snapshot rhythm: twice a second while the pairing server is on. The
    // player page answers through refs, so this never blocks or re-renders.
    const timer = window.setInterval(() => {
      if (!statusRef.current?.running) return;
      const state = currentRemoteState() ?? idleState();
      window.cynora?.remote?.sendState({ ...state, accent: accentRef.current });
    }, 500);
    return () => {
      offStatus();
      offCommand();
      window.clearInterval(timer);
    };
  }, []);

  return null;
}

function idleState(): RemotePlaybackState {
  return {
    status: "idle",
    note: null,
    title: null,
    subtitle: null,
    positionSec: 0,
    durationSec: 0,
    bufferedEnd: 0,
    playing: false,
    volume: 1,
    muted: false,
    canPrev: false,
    canNext: false,
  };
}
