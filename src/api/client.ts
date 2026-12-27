// Transport for the Elementum JSON API (all routes live under /api).
//
// Engine origin resolution order:
//   1. The value the Electron main process reports via preload (setEngineOrigin).
//   2. ?engine= query param (dev convenience for browser previews).
//   3. localStorage "cynora.engineOrigin".
//   4. Default: the wave-1 test port 66220.

export const DEFAULT_ENGINE_ORIGIN = "http://127.0.0.1:62220";

let originOverride: string | null = null;

export function setEngineOrigin(value: string | null | undefined): void {
  originOverride = value ? value.replace(/\/+$/, "") : null;
}

export function engineOrigin(): string {
  return originOverride ?? ambientOrigin() ?? DEFAULT_ENGINE_ORIGIN;
}

function ambientOrigin(): string | null {
  if (typeof window === "undefined") return null;
  const fromQuery = new URLSearchParams(window.location.search).get("engine");
  if (fromQuery) return fromQuery.replace(/\/+$/, "");
  try {
    return localStorage.getItem("cynora.engineOrigin");
  } catch {
    return null;
  }
}

export function apiBase(): string {
  return `${engineOrigin()}/api`;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly message: string,
  ) {
    super(`Elementum API ${status} ${code}: ${message}`);
    this.name = "ApiError";
  }
}

export class ApiTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`Elementum API did not answer within ${timeoutMs}ms`);
    this.name = "ApiTimeoutError";
  }
}

export const DEFAULT_TIMEOUT_MS = 30_000;

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  params?: Record<string, string | number | undefined | null>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, params, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

  const url = new URL(apiBase() + path);
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const abortFromOuter = () => controller.abort();
  signal?.addEventListener("abort", abortFromOuter);

  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    if (response.status === 204) return undefined as T;

    const text = await response.text();
    let parsed: unknown;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = undefined;
      }
    }

    if (!response.ok) {
      const errorBody = (parsed as { error?: { code?: string; message?: string } } | undefined)?.error;
      throw new ApiError(
        response.status,
        errorBody?.code ?? "internal_error",
        errorBody?.message ?? response.statusText,
      );
    }

    return parsed as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiTimeoutError(timeoutMs);
    if (error instanceof TypeError) {
      // fetch() network failure: engine unreachable, refused connection, CORS.
      throw new ApiError(0, "network_error", error.message);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromOuter);
  }
}
