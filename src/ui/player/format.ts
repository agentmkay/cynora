// Display formatting shared by the player components.

import type { Stream } from "../../api/types";

/** 65 -> "1:05", 3723 -> "1:02:03". */
export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const whole = Math.floor(totalSeconds);
  const s = whole % 60;
  const m = Math.floor((whole / 60) % 60);
  const h = Math.floor(whole / 3600);
  const ss = String(s).padStart(2, "0");
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${ss}`;
  return `${m}:${ss}`;
}

export function formatSize(bytes: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const gib = bytes / 1024 ** 3;
  if (gib >= 1) return `${gib.toFixed(1)} GB`;
  const mib = bytes / 1024 ** 2;
  return `${Math.round(mib)} MB`;
}

export function formatRate(bytesPerSecond: number): string | null {
  if (!bytesPerSecond || bytesPerSecond <= 0) return null;
  const mib = bytesPerSecond / 1024 ** 2;
  return mib >= 1 ? `${mib.toFixed(1)} MB/s` : `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
}

/** "1080p Blu-Ray · H.264" — the label stored with resume points. */
export function streamLabel(stream: Stream): string {
  return [stream.resolution, stream.rip, stream.codec].filter(Boolean).join(" ") || stream.name;
}
