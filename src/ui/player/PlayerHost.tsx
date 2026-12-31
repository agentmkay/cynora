// Persistent home of the player surface: mounted once at app level so the
// single video element and its session survive route changes while the film
// plays in the picture-in-picture window. Renders nothing while no film is
// open, and renders the full-screen surface (hidden while popped out) when
// one is.

import { usePlayerSession } from "./playerSession";
import { PlayerSurface } from "./PlayerPage";

export function PlayerHost() {
  const session = usePlayerSession();
  if (!session.target) return null;
  return (
    <PlayerSurface
      target={session.target}
      poppedOut={session.poppedOut}
      startFromTop={session.startFromTop}
      startOverNonce={session.startOverNonce}
    />
  );
}
