// SINGLE BRANDING FILE.
// Every user-visible brand string and the product palette live here. The final
// product name is applied by changing BRAND.name only: the window title (main
// process), the sidebar wordmark and the boot screens all read from it.
// Internal identifiers that are NOT user-visible and stay as-is: the package
// name "cynora-app" in package.json, the flx-app folder path on disk, and the
// CYNORA_* environment variables.

export const BRAND = {
  name: "Cynora",
  tagline: "Cinema, close at hand.",
} as const;

/**
 * Palette. Mirrored as CSS custom properties in src/renderer/index.css; when
 * changing a color here, change the same custom property there.
 */
export const colors = {
  bg: "#07080a",
  surface: "#0d0e12",
  raised: "#14161b",
  border: "rgba(255, 255, 255, 0.07)",
  text: "#f4f4f6",
  textDim: "#9ba1ac",
  textFaint: "#5d626d",
  accent: "#e0a63d",
  accentHover: "#edb957",
  ok: "#3fc380",
  danger: "#ff6f61",
} as const;
