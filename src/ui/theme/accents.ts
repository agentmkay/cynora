// Accent color presets for the theme picker (Settings).
// Each preset drives --accent, --accent-hover, --accent-ink and --accent-rgb
// (an "R, G, B" triplet used by rgba(var(--accent-rgb), alpha) rules).
// The default mirrors src/ui/theme/theme.ts and the Cynora brand gold.

export interface AccentPreset {
  id: string;
  label: string;
  /** Button / highlight color. */
  accent: string;
  /** Hover variant. */
  hover: string;
  /** Text color placed on top of accent surfaces. */
  ink: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: "cynora", label: "Cynora Orange", accent: "#e0a63d", hover: "#edb957", ink: "#191204" },
  { id: "crimson", label: "Crimson", accent: "#e0453a", hover: "#f05a4f", ink: "#2a0b08" },
  { id: "teal", label: "Teal", accent: "#2ec4b6", hover: "#49d8cb", ink: "#042a26" },
  { id: "violet", label: "Violet", accent: "#9b5bff", hover: "#af79ff", ink: "#180436" },
  { id: "gold", label: "Gold", accent: "#f0c24b", hover: "#f7d06a", ink: "#2a1d04" },
  { id: "green", label: "Green", accent: "#3fc380", hover: "#5bd496", ink: "#06251a" },
  { id: "blue", label: "Blue", accent: "#4aa3ff", hover: "#67b5ff", ink: "#0a2239" },
  { id: "pink", label: "Pink", accent: "#ff5f7e", hover: "#ff7a94", ink: "#38060f" },
];

export const DEFAULT_ACCENT_ID = "cynora";

export function presetById(id: string): AccentPreset | null {
  return ACCENT_PRESETS.find((preset) => preset.id === id) ?? null;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match || match[1] === undefined) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function isValidHexColor(value: string): boolean {
  return hexToRgb(value) !== null;
}

function mixChannel(channel: number, target: number, ratio: number): number {
  return Math.round(channel + (target - channel) * ratio);
}

function mixHex(hex: string, target: [number, number, number], ratio: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#e0a63d";
  const [tr, tg, tb] = target;
  const mixed = rgb.map((channel, index) => mixChannel(channel, [tr, tg, tb][index] ?? 0, ratio));
  return `#${mixed.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/** Relative luminance (0 dark - 1 bright) to pick readable button ink. */
function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((part) => {
    const scaled = part / 255;
    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

export interface ResolvedAccent {
  id: string;
  label: string;
  accent: string;
  hover: string;
  ink: string;
}

/** Custom hex colors get a derived hover and a readable ink automatically. */
export function resolveAccent(id: string, customHex: string | null): ResolvedAccent {
  const preset = presetById(id);
  if (preset) return { ...preset };
  const hex = customHex && isValidHexColor(customHex) ? (customHex.startsWith("#") ? customHex : `#${customHex}`) : null;
  if (!hex) {
    const fallback = ACCENT_PRESETS[0] ?? ACCENT_PRESETS.find((p) => p.id === DEFAULT_ACCENT_ID);
    return fallback
      ? { ...fallback }
      : { id: "cynora", label: "Cynora Orange", accent: "#e0a63d", hover: "#edb957", ink: "#191204" };
  }
  const bright = luminance(hex) > 0.35;
  return {
    id: "custom",
    label: "Custom",
    accent: hex,
    hover: mixHex(hex, bright ? [255, 255, 255] : [255, 255, 255], 0.18),
    ink: bright ? "#17130a" : "#fdfdfd",
  };
}

export function accentRgbTriplet(hex: string): string {
  const rgb = hexToRgb(hex);
  return rgb ? rgb.join(", ") : "224, 166, 61";
}
