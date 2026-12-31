// The phone remote: a tiny HTTP server that lives inside the app while
// pairing is on. It serves one page (the couch remote), keeps an event
// stream open per phone, and forwards tappable commands into the app.
//
// Rules it keeps: a one-time token in the URL path gates EVERY route (any
// other path gets a flat 404), the token rotates every time pairing turns
// on, the server binds to the Mac's LAN address only, and switching pairing
// off (or quitting the app) tears the whole thing down.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { renderRemotePage } from "./remotePage";

export interface RemoteStatus {
  running: boolean;
  /** Full pairing URL, token included. Null while off. */
  url: string | null;
  lanAddress: string | null;
  port: number | null;
  /** Phones with an open event stream. */
  clients: number;
  error: string | null;
}

export interface RemoteCommand {
  type: "toggle-play" | "seek" | "seek-to" | "volume" | "toggle-mute" | "toggle-fullscreen" | "episode";
  /** Seconds for seek, 0.01 steps for volume. */
  delta?: number;
  seconds?: number;
  dir?: "next" | "prev";
}

const BODY_LIMIT = 2048;
const TOKEN_PATH = new RegExp("^/([A-Za-z0-9_-]{10,40})");

export function pickLanAddress(): string | null {
  const tables = networkInterfaces();
  const names = Object.keys(tables).sort((a, b) => {
    const rank = (name: string): number => (name.startsWith("en") ? 0 : name.startsWith("eth") ? 1 : 2);
    return rank(a) - rank(b);
  });
  for (const name of names) {
    for (const net of tables[name] ?? []) {
      if (net.family !== "IPv4" || net.internal) continue;
      if (net.address.startsWith("169.254.")) continue; // APIPA: no LAN behind it
      return net.address;
    }
  }
  return null;
}

export class RemoteShare {
  private server: Server | null = null;
  private token = "";
  private lanAddress: string | null = null;
  private streams = new Set<ServerResponse>();
  private keepalive: NodeJS.Timeout | null = null;
  private latestState: Record<string, unknown> | null = null;

  constructor(
    private readonly hooks: {
      onStatus: (status: RemoteStatus) => void;
      onCommand: (command: RemoteCommand) => void;
    },
  ) {}

  get status(): RemoteStatus {
    if (!this.server) {
      return { running: false, url: null, lanAddress: this.lanAddress, port: null, clients: 0, error: null };
    }
    const port = (this.server.address() as AddressInfo | null)?.port ?? null;
    return {
      running: true,
      url: this.url(),
      lanAddress: this.lanAddress,
      port,
      clients: this.streams.size,
      error: null,
    };
  }

  private url(): string | null {
    if (!this.server || !this.lanAddress) return null;
    const port = (this.server.address() as AddressInfo | null)?.port ?? null;
    return port ? `http://${this.lanAddress}:${port}/${this.token}` : null;
  }

  async start(): Promise<RemoteStatus> {
    if (this.server) return this.status;
    const lanAddress = pickLanAddress();
    if (!lanAddress) {
      return this.emit({
        running: false, url: null, lanAddress: null, port: null, clients: 0,
        error: "No Wi-Fi or Ethernet address found on this Mac, so there is nothing for a phone to pair with.",
      });
    }
    this.lanAddress = lanAddress;
    this.token = randomBytes(12).toString("base64url");
    const server = createServer((request, response) => this.handle(request, response));
    // A phone walking out of range mid-response must never crash the app.
    server.on("clientError", (_error, socket) => socket.destroy());
    this.server = server;
    const listening = new Promise<void>((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });
    try {
      // Port 0: the OS picks a free high port on the LAN interface only.
      server.listen({ port: 0, host: lanAddress, exclusive: true });
      await listening;
    } catch (error) {
      server.close();
      this.server = null;
      this.lanAddress = null;
      return this.emit({
        running: false, url: null, lanAddress, port: null, clients: 0,
        error: `Could not open a local port: ${error instanceof Error ? error.message : String(error)}`,
      });
    }
    this.keepalive = setInterval(() => {
      for (const stream of this.streams) this.write(stream, ": ping\n\n");
    }, 15_000);
    this.keepalive.unref();
    this.hooks.onStatus(this.status);
    return this.status;
  }

  async stop(): Promise<RemoteStatus> {
    if (this.keepalive) {
      clearInterval(this.keepalive);
      this.keepalive = null;
    }
    for (const stream of this.streams) stream.end();
    this.streams.clear();
    const server = this.server;
    this.server = null;
    this.token = "";
    this.latestState = null;
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    return this.emit({ running: false, url: null, lanAddress: this.lanAddress, port: null, clients: 0, error: null });
  }

  /** Cache the newest playback snapshot and push it to every phone. */
  pushState(state: unknown): void {
    this.latestState = typeof state === "object" && state !== null ? { ...(state as object) } : null;
    if (!this.server || this.streams.size === 0) return;
    this.writeAll(`data: ${JSON.stringify(this.latestState)}\n\n`);
  }

  private writeAll(payload: string): void {
    for (const stream of this.streams) this.write(stream, payload);
  }

  private write(stream: ServerResponse, payload: string): void {
    try {
      stream.write(payload);
    } catch {
      this.drop(stream);
    }
  }

  private drop(stream: ServerResponse): void {
    if (!this.streams.delete(stream)) return;
    stream.end();
    this.hooks.onStatus(this.status);
  }

  private emit(status: RemoteStatus): RemoteStatus {
    this.hooks.onStatus(status);
    return status;
  }

  private refuse(response: ServerResponse, code = 404): void {
    response.writeHead(code, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    response.end("Not found");
  }

  private handle(request: IncomingMessage, response: ServerResponse): void {
    const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
    const match = TOKEN_PATH.exec(url.pathname);
    const method = request.method ?? "GET";
    // The token lives in the path; anything else is refused flat, so the
    // server does not even hint that it exists.
    if (!match || match[1] !== this.token) {
      this.refuse(response);
      return;
    }
    const route = url.pathname.slice(match[1].length + 1);
    if (method === "GET" && (route === "" || route === "/")) {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      response.end(renderRemotePage(this.latestState?.accent as string | undefined));
      return;
    }
    if (method === "GET" && route === "/events") {
      this.openStream(response);
      return;
    }
    if (method === "GET" && route === "/state") {
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify(this.latestState ?? { status: "idle" }));
      return;
    }
    if (method === "POST" && route === "/command") {
      this.handleCommand(request, response);
      return;
    }
    this.refuse(response);
  }

  private openStream(response: ServerResponse): void {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    });
    response.write("retry: 3000\n\n");
    response.write(`data: ${JSON.stringify(this.latestState ?? { status: "idle" })}\n\n`);
    this.streams.add(response);
    response.on("close", () => this.drop(response));
    response.on("error", () => this.drop(response));
    this.hooks.onStatus(this.status);
  }

  private handleCommand(request: IncomingMessage, response: ServerResponse): void {
    // The phone page always sends both markers; a cross-site page can send
    // neither (browsers block custom headers on cross-origin posts), so
    // this doubles as a CSRF gate.
    const contentType = String(request.headers["content-type"] ?? "");
    const marked = request.headers["x-cynora-remote"] === "1";
    if (!contentType.includes("application/json") || !marked) {
      this.refuse(response, 415);
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        request.destroy();
        return;
      }
      chunks.push(chunk as Buffer);
    });
    request.on("end", () => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        this.refuse(response, 400);
        return;
      }
      const command = sanitizeCommand(parsed);
      if (!command) {
        this.refuse(response, 400);
        return;
      }
      this.hooks.onCommand(command);
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      response.end(JSON.stringify({ ok: true }));
    });
  }
}

/** Only known commands with sane numbers ever reach the renderer. */
function sanitizeCommand(raw: unknown): RemoteCommand | null {
  if (typeof raw !== "object" || raw === null) return null;
  const body = raw as Record<string, unknown>;
  const type = body.type;
  switch (type) {
    case "toggle-play":
    case "toggle-mute":
    case "toggle-fullscreen":
      return { type };
    case "seek": {
      const delta = body.delta;
      if (typeof delta !== "number" || !Number.isFinite(delta)) return null;
      const clamped = Math.max(-3600, Math.min(3600, Math.round(delta)));
      return clamped === 0 ? null : { type, delta: clamped };
    }
    case "volume": {
      const delta = body.delta;
      if (typeof delta !== "number" || !Number.isFinite(delta)) return null;
      const clamped = Math.max(-0.5, Math.min(0.5, Math.round(delta * 100) / 100));
      return clamped === 0 ? null : { type, delta: clamped };
    }
    case "seek-to": {
      const seconds = body.seconds;
      if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null;
      return { type: "seek-to", seconds: Math.max(0, Math.min(345_600, seconds)) };
    }
    case "episode": {
      const dir = body.dir;
      if (dir !== "next" && dir !== "prev") return null;
      return { type, dir };
    }
    default:
      return null;
  }
}
