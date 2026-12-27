// Built-in profile avatars: eight bright, cartoon-clean characters drawn as
// inline SVG (no image generation, no external assets). Each avatar is a flat
// character on its own solid tile; the wrapper clips the tile round.

import type { ReactNode } from "react";
import type { AvatarId } from "../../store/profilesTypes";

interface AvatarDefinition {
  label: string;
  node: ReactNode;
}

const POPCORN: AvatarDefinition = {
  label: "Popcorn",
  node: (
    <>
      <rect width="64" height="64" fill="#f2b23a" />
      {/* puffs */}
      <circle cx="24" cy="24" r="6.5" fill="#f7e8c9" />
      <circle cx="40" cy="24" r="6.5" fill="#f7e8c9" />
      <circle cx="28.5" cy="28" r="5.5" fill="#f7e8c9" />
      <circle cx="35.5" cy="28" r="5.5" fill="#f7e8c9" />
      <circle cx="32" cy="21" r="6.5" fill="#ffffff" />
      {/* face on the front puff */}
      <circle cx="29.6" cy="20.4" r="1" fill="#2b2f3a" />
      <circle cx="34.4" cy="20.4" r="1" fill="#2b2f3a" />
      <path d="M30 23.4 q2 1.8 4 0" stroke="#2b2f3a" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      {/* box with red stripes */}
      <rect x="19" y="30" width="26" height="5.5" rx="2.5" fill="#ffffff" />
      <path d="M20 36 L44 36 L41 54 L23 54 Z" fill="#ffffff" />
      <path d="M26 36 L30.5 36 L29.2 54 L24.7 54 Z" fill="#e0453a" />
      <path d="M35.5 36 L40 36 L38.8 54 L34.3 54 Z" fill="#e0453a" />
    </>
  ),
};

const FOX: AvatarDefinition = {
  label: "Fox",
  node: (
    <>
      <rect width="64" height="64" fill="#2ec4b6" />
      {/* ears */}
      <path d="M13 24 L20 8 L27 20 Z" fill="#ff8c42" />
      <path d="M51 24 L44 8 L37 20 Z" fill="#ff8c42" />
      <path d="M16.5 19.5 L20 11.5 L23.8 18 Z" fill="#ffe3c2" />
      <path d="M47.5 19.5 L44 11.5 L40.2 18 Z" fill="#ffe3c2" />
      {/* head */}
      <circle cx="32" cy="35" r="19" fill="#ff8c42" />
      <ellipse cx="32" cy="42.5" rx="10.5" ry="8" fill="#ffffff" />
      {/* eyes */}
      <circle cx="25" cy="32" r="2.4" fill="#2b2f3a" />
      <circle cx="39" cy="32" r="2.4" fill="#2b2f3a" />
      {/* nose + mouth */}
      <path d="M29 38.5 h6 l-3 3.6 z" fill="#2b2f3a" />
      <path d="M32 42.4 v2.2 m0 0 q-1.6 2.4 -4.2 1 m4.2 -1 q1.6 2.4 4.2 1" stroke="#2b2f3a" strokeWidth="1.2" fill="none" strokeLinecap="round" />
    </>
  ),
};

const ROBOT: AvatarDefinition = {
  label: "Robot",
  node: (
    <>
      <rect width="64" height="64" fill="#4aa3ff" />
      {/* antenna + side ears */}
      <line x1="32" y1="22" x2="32" y2="14" stroke="#dbe4f0" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="32" cy="11.5" r="3.6" fill="#ffd166" />
      <rect x="11.5" y="31" width="4.5" height="9" rx="2.2" fill="#c3cfe0" />
      <rect x="48" y="31" width="4.5" height="9" rx="2.2" fill="#c3cfe0" />
      {/* head */}
      <rect x="16" y="21" width="32" height="27" rx="8" fill="#e9eef6" />
      <rect x="21" y="29" width="22" height="11.5" rx="5.75" fill="#23262e" />
      <circle cx="27.5" cy="34.8" r="2.6" fill="#7ef0c2" />
      <circle cx="36.5" cy="34.8" r="2.6" fill="#7ef0c2" />
      <rect x="26.5" y="44" width="3.2" height="2.6" rx="1.2" fill="#aeb9cc" />
      <rect x="30.8" y="44" width="3.2" height="2.6" rx="1.2" fill="#aeb9cc" />
      <rect x="35.1" y="44" width="3.2" height="2.6" rx="1.2" fill="#aeb9cc" />
    </>
  ),
};

const GHOST: AvatarDefinition = {
  label: "Ghost",
  node: (
    <>
      <rect width="64" height="64" fill="#6c7bff" />
      <path
        d="M32 11 C22.5 11 17 18.5 17 29 L17 48.5 Q20 44.5 23 48.5 Q26 52.5 29 48.5 Q32 44.5 35 48.5 Q38 52.5 41 48.5 Q44 44.5 47 48.5 L47 29 C47 18.5 41.5 11 32 11 Z"
        fill="#ffffff"
      />
      <ellipse cx="25.5" cy="30" rx="2.6" ry="3.6" fill="#23262e" />
      <ellipse cx="38.5" cy="30" rx="2.6" ry="3.6" fill="#23262e" />
      <circle cx="21.5" cy="36.5" r="2.6" fill="#ffb3c1" opacity="0.85" />
      <circle cx="42.5" cy="36.5" r="2.6" fill="#ffb3c1" opacity="0.85" />
      <ellipse cx="32" cy="39" rx="2.4" ry="3.2" fill="#23262e" />
    </>
  ),
};

const CAT: AvatarDefinition = {
  label: "Cat",
  node: (
    <>
      <rect width="64" height="64" fill="#ffd166" />
      {/* ears */}
      <path d="M14 21 L21.5 9 L27 19 Z" fill="#8d93a1" />
      <path d="M50 21 L42.5 9 L37 19 Z" fill="#8d93a1" />
      <path d="M17.5 17.5 L21.5 11.5 L24.5 16.5 Z" fill="#ff9db4" />
      <path d="M46.5 17.5 L42.5 11.5 L39.5 16.5 Z" fill="#ff9db4" />
      {/* head */}
      <circle cx="32" cy="35" r="19" fill="#8d93a1" />
      {/* forehead stripes */}
      <path d="M32 17.5 v5.5 M27 19.5 l1.6 4.6 M37 19.5 l-1.6 4.6" stroke="#6f7584" strokeWidth="2" strokeLinecap="round" />
      {/* eyes */}
      <circle cx="25" cy="33" r="2.5" fill="#23262e" />
      <circle cx="39" cy="33" r="2.5" fill="#23262e" />
      {/* muzzle */}
      <ellipse cx="32" cy="42" rx="9.5" ry="6.8" fill="#f4f6fa" />
      <path d="M30 39.6 h4 l-2 2.8 z" fill="#ff9db4" />
      <path d="M32 42.6 v1.8 m0 0 q-1.4 2 -3.6 .9 m3.6 -.9 q1.4 2 3.6 .9" stroke="#2b2f3a" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      {/* whiskers */}
      <path d="M18.5 39.5 L11 37.5 M18.5 42.5 L11 43.5 M45.5 39.5 L53 37.5 M45.5 42.5 L53 43.5" stroke="#6f7584" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
};

const CLAPPER: AvatarDefinition = {
  label: "Clapper",
  node: (
    <>
      <rect width="64" height="64" fill="#ff5f7e" />
      {/* top bar with stripes */}
      <rect x="13" y="21" width="38" height="9" rx="3" fill="#23262e" />
      <path d="M18.5 21 L23.5 21 L22.5 30 L17.5 30 Z" fill="#ffffff" />
      <path d="M28.5 21 L33.5 21 L32.5 30 L27.5 30 Z" fill="#ffffff" />
      <path d="M38.5 21 L43.5 21 L42.5 30 L37.5 30 Z" fill="#ffffff" />
      {/* slate body */}
      <rect x="13" y="33" width="38" height="21" rx="4" fill="#2b2e38" />
      <rect x="18" y="39" width="19" height="3.2" rx="1.6" fill="#4a4e5c" />
      <rect x="18" y="45.5" width="13" height="3.2" rx="1.6" fill="#3a3e4a" />
      <circle cx="44.5" cy="45.5" r="3.4" fill="#f2b23a" />
    </>
  ),
};

const COMET: AvatarDefinition = {
  label: "Comet",
  node: (
    <>
      <rect width="64" height="64" fill="#9b5bff" />
      {/* trail */}
      <path d="M13 46 Q25 42 39 31" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" fill="none" opacity="0.9" />
      <path d="M17 51 Q27 48 37 39" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity="0.45" />
      {/* core */}
      <circle cx="42.5" cy="26" r="8.5" fill="#ffd166" />
      <circle cx="39.8" cy="23.4" r="2.6" fill="#ffffff" opacity="0.9" />
      {/* stars */}
      <path d="M20 18 L21.4 21.6 L25 23 L21.4 24.4 L20 28 L18.6 24.4 L15 23 L18.6 21.6 Z" fill="#ffffff" opacity="0.95" />
      <path d="M49 47 L50 49.6 L52.6 50.6 L50 51.6 L49 54.2 L48 51.6 L45.4 50.6 L48 49.6 Z" fill="#ffffff" opacity="0.8" />
    </>
  ),
};

const SMILE: AvatarDefinition = {
  label: "Smile",
  node: (
    <>
      <rect width="64" height="64" fill="#3fc380" />
      <circle cx="32" cy="32" r="17.5" fill="#ffd166" />
      {/* happy closed eyes */}
      <path d="M23.5 28.5 q3 -3.6 6 0 M34.5 28.5 q3 -3.6 6 0" stroke="#2b2f3a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* grin */}
      <path d="M23.5 37 q8.5 7.6 17 0" stroke="#2b2f3a" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      <circle cx="21.5" cy="34.5" r="2.8" fill="#ff9db4" opacity="0.9" />
      <circle cx="42.5" cy="34.5" r="2.8" fill="#ff9db4" opacity="0.9" />
    </>
  ),
};

const AVATARS: Record<AvatarId, AvatarDefinition> = {
  popcorn: POPCORN,
  fox: FOX,
  robot: ROBOT,
  ghost: GHOST,
  cat: CAT,
  clapper: CLAPPER,
  comet: COMET,
  smile: SMILE,
};

export const AVATAR_LIST = Object.entries(AVATARS).map(([id, def]) => ({
  id: id as AvatarId,
  label: def.label,
}));

export function Avatar({
  id,
  size = 36,
  className,
}: {
  id: AvatarId;
  size?: number;
  className?: string;
}) {
  const def = AVATARS[id] ?? AVATARS.popcorn;
  return (
    <span
      className={`avatar${className ? ` ${className}` : ""}`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={def.label}
    >
      <svg viewBox="0 0 64 64" width="100%" height="100%" aria-hidden focusable="false">
        {def.node}
      </svg>
    </span>
  );
}
