// Screenshot choreography helpers (dev only, driven by CYNORA_CAPTURE_DIR).

export const captureMode =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("capture");

/** Renderer-side registry of shots already requested, so pages remounted
 * during the capture tour never fire the same shot twice. */
export const shotsTaken = new Set<string>();

export function captureReady(name: string): void {
  if (shotsTaken.has(name)) return;
  shotsTaken.add(name);
  window.cynora?.captureReady(name);
}

/** Fire a shot only the first time it is requested across remounts. */
export function captureReadyOnce(name: string): void {
  if (shotsTaken.has(name)) return;
  captureReady(name);
}

/** Resolves once the named shot has been requested (immediately if already
 * taken), with a timeout fallback so the tour never stalls forever. */
export function waitForShot(name: string, timeoutMs = 25_000): Promise<boolean> {
  if (shotsTaken.has(name)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const started = Date.now();
    const check = () => {
      if (shotsTaken.has(name)) return resolve(true);
      if (Date.now() - started >= timeoutMs) {
        console.error(`[capture] shot "${name}" never fired`);
        return resolve(false);
      }
      setTimeout(check, 200);
    };
    check();
  });
}

export function dispatchCaptureSearch(): void {
  window.dispatchEvent(new CustomEvent("cynora:capture-search"));
}

/**
 * Resolves once the images currently in the viewport have finished loading
 * (or the cap runs out), plus a small paint settle. Keeps screenshots from
 * catching skeletons or half-loaded posters.
 */
export async function waitForImages(timeoutMs = 8_000): Promise<void> {
  const started = Date.now();
  const pending = Array.from(document.images).filter((img) => {
    if (img.complete) return false;
    const rect = img.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < window.innerHeight;
  });
  await Promise.race([
    Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener("load", () => resolve(), { once: true });
            img.addEventListener("error", () => resolve(), { once: true });
          }),
      ),
    ),
    new Promise<void>((resolve) => {
      const check = () => {
        if (Date.now() - started >= timeoutMs) resolve();
        else setTimeout(check, 200);
      };
      setTimeout(check, 200);
    }),
  ]);
  await new Promise((resolve) => setTimeout(resolve, 250));
}
