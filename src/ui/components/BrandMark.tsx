// The brand mark: one component, used everywhere the wordmark appears.
// Renders the custom logo image when one has been dropped in (see
// findBrandLogo in src/main/appInfo.ts for the search paths; the documented
// drop folder is ~/.capy/work/cynora-brand/logo.png), and falls back to the
// styled CYNORA wordmark.

import { useEffect, useState } from "react";
import { BRAND } from "../theme/theme";

let cachedLogo: string | null | undefined;

async function loadLogo(): Promise<string | null> {
  if (cachedLogo !== undefined) return cachedLogo;
  try {
    cachedLogo = (await window.cynora?.getBrandLogo()) ?? null;
  } catch {
    cachedLogo = null;
  }
  return cachedLogo;
}

export function BrandMark({ className }: { className?: string }) {
  const [logo, setLogo] = useState<string | null>(cachedLogo ?? null);

  useEffect(() => {
    if (cachedLogo !== undefined) return;
    let cancelled = false;
    void loadLogo().then((found) => {
      if (!cancelled && found) setLogo(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (logo) {
    return <img className={`brand-mark brand-mark-img${className ? ` ${className}` : ""}`} src={logo} alt={BRAND.name} draggable={false} />;
  }
  return (
    <div className={`brand-mark brand-mark-text${className ? ` ${className}` : ""}`} aria-label={BRAND.name}>
      {BRAND.name}
      <span className="brand-dot" aria-hidden>
        .
      </span>
    </div>
  );
}
