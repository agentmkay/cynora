// Shared TMDB logo-image picker (title pages + home hero).
// Preferred logo image: English first, then language-free, then whatever exists.

import type { Images } from "../api/types";

export function pickLogo(images: Images | undefined): string | null {
  const logos = images?.logos ?? [];
  return (
    logos.find((logo) => logo.language === "en")?.url ??
    logos.find((logo) => logo.language === null)?.url ??
    logos[0]?.url ??
    null
  );
}
