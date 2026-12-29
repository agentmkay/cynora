// Popcorn splash: the app's loading visual. A striped popcorn box shaking
// while kernels pop out of it with a snappy, staggered pop — steam curls
// above, an accent-tinted glow breathing below. Pure inline SVG + CSS
// keyframes (see .splash-* and @keyframes splash-* in index.css), no images,
// no video. Variants:
//   full   — gate screens (app launch, engine start, first-run setup)
//   inline — small row used inside sections while a long fetch runs (>300ms)

export function Splash({
  label,
  sub,
  variant = "full",
  size = 120,
}: {
  label?: string;
  sub?: string;
  variant?: "full" | "inline";
  size?: number;
}) {
  return (
    <div className={`splash splash-${variant}`}>
      <PopcornBox size={size} />
      {label ? <div className="splash-label">{label}</div> : null}
      {sub ? <div className="splash-sub">{sub}</div> : null}
    </div>
  );
}

/** Just the animated popcorn box, for embedding next to other UI. */
export function PopcornBox({ size = 120 }: { size?: number }) {
  const kernel = (
    key: string,
    cx: number,
    cy: number,
    r: number,
    fill: string,
    vars: Record<string, string>,
  ) => (
    <circle
      key={key}
      className="splash-kernel"
      style={vars as React.CSSProperties}
      cx={cx}
      cy={cy}
      r={r}
      fill={fill}
    />
  );
  return (
    <svg
      className="splash-art"
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role="img"
      aria-label="Popcorn popping"
      focusable="false"
    >
      {/* glow pool under the box: a white core inside the accent-tinted halo,
          both breathing (accent follows the theme picker) */}
      <ellipse className="splash-glow-accent" cx="60" cy="106" rx="44" ry="10" />
      <ellipse className="splash-glow" cx="60" cy="106" rx="30" ry="6.5" />

      {/* steam curls rising off the fresh popcorn */}
      <g className="splash-steam">
        <path className="splash-wisp wisp-a" d="M46 42 C43 36 49 32 46 26 C44 22 47 19 46 16" />
        <path className="splash-wisp wisp-b" d="M60 40 C63 34 57 30 60 24 C62 20 59 17 60 13" />
        <path className="splash-wisp wisp-c" d="M74 42 C71 36 77 32 74 26 C72 22 75 19 74 15" />
      </g>

      {/* kernels mid-pop: arcs launch with a snap, drift, then fall back.
          Timing (delay + duration) is deliberately uneven so the pops feel
          organic; --krot spins each kernel on its way. */}
      <g className="splash-kernels">
        {kernel("k1", 46, 50, 4.6, "#f7e8c9", { "--kx": "-26px", "--ky": "-36px", "--kd": "1.7s", "--kdelay": "0s", "--krot": "-40deg" })}
        {kernel("k2", 74, 50, 4.2, "#ffffff", { "--kx": "24px", "--ky": "-48px", "--kd": "2s", "--kdelay": "0.35s", "--krot": "55deg" })}
        {kernel("k3", 60, 48, 3.6, "#f7e8c9", { "--kx": "-4px", "--ky": "-56px", "--kd": "1.8s", "--kdelay": "0.75s", "--krot": "18deg" })}
        {kernel("k4", 82, 54, 3.4, "#f0d9a8", { "--kx": "37px", "--ky": "-22px", "--kd": "1.9s", "--kdelay": "1.1s", "--krot": "-65deg" })}
        {kernel("k5", 38, 54, 3.4, "#ffffff", { "--kx": "-39px", "--ky": "-18px", "--kd": "2.1s", "--kdelay": "1.4s", "--krot": "48deg" })}
        {kernel("k6", 66, 52, 2.9, "#ffffff", { "--kx": "10px", "--ky": "-62px", "--kd": "2.2s", "--kdelay": "1.75s", "--krot": "-24deg" })}
        {kernel("k7", 52, 52, 2.6, "#f0d9a8", { "--kx": "-16px", "--ky": "-44px", "--kd": "1.6s", "--kdelay": "2.05s", "--krot": "70deg" })}
      </g>

      {/* puffs crowding the box mouth; a slow bob keeps the pile alive */}
      <g className="splash-puff">
        <circle cx="38" cy="47" r="9.5" fill="#f7e8c9" />
        <circle cx="82" cy="47" r="9.5" fill="#f7e8c9" />
        <circle cx="48" cy="40" r="10.5" fill="#ffffff" />
        <circle cx="72" cy="40" r="10.5" fill="#ffffff" />
        <circle cx="60" cy="35" r="12" fill="#ffffff" />
        <circle cx="52" cy="47" r="9" fill="#f0d9a8" />
        <circle cx="68" cy="47" r="9" fill="#f0d9a8" />
      </g>

      {/* striped box, wider at the mouth like the app icon */}
      <g className="splash-box">
        <rect x="30" y="55" width="60" height="8" rx="4" fill="#ffffff" />
        <path d="M32 63 L88 63 L80 108 L40 108 Z" fill="#ffffff" />
        <path d="M44.5 63 L55 63 L53.4 108 L45.8 108 Z" fill="#e0453a" />
        <path d="M65 63 L75.5 63 L74.2 108 L66.6 108 Z" fill="#e0453a" />
        <path d="M32 63 L40 63 L41.9 108 L40 108 Z" fill="#f6f6f6" opacity="0.6" />
      </g>
    </svg>
  );
}
