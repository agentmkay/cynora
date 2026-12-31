// Audio compatibility with the video element (Electron/Chromium), verified live
// on this Mac against Electron 45: AAC, MP3, Opus and FLAC decode; AC-3, E-AC-3
// and DTS do not. An undecodable audio track plays as a silent film: the video
// keeps going, the audio track is dropped without any error event.
//
// Evidence sources, in order of trust:
//   1. Stream.audio, the engine's own enum (MP3, AAC | AC3, DTS, DTS HD, DTS HD MA).
//   2. The release name when the engine leaves audio null: providers often
//      skip parsing tokens like DDP5.1 (Dolby Digital Plus = E-AC-3).
// Nothing is invented: a stream with neither signal stays "unknown".

import type { Stream, StreamAudio } from "../../api/types";

export type AudioCompat = "compatible" | "unknown" | "incompatible";

/** Engine-reported audio values the video element cannot decode on Mac or Windows. */
const ENGINE_INCOMPATIBLE: ReadonlySet<StreamAudio> = new Set<StreamAudio>([
  "AC3",
  "DTS",
  "DTS HD",
  "DTS HD MA",
]);

/** Engine-reported audio values the video element decodes everywhere. */
const ENGINE_COMPATIBLE: ReadonlySet<StreamAudio> = new Set<StreamAudio>(["MP3", "AAC"]);

/** Release-name tokens for undecodable tracks, most specific first. DDP/DD+
 * are Dolby Digital Plus (E-AC-3); DTS covers DTS, DTS-HD and DTS-HD MA. */
const NAME_INCOMPATIBLE_RE =
  /true-?hd|atmos|dolby[ .]?digital[ .]?(plus)?|dts[-. 0-9a-z]*|e-?ac-?3|ac-?3|ddp[. 0-9]*|dd\+[. 0-9]*|\bdd[ .-]?[25678][. 0-9]*/i;

/** Release-name tokens for decodable tracks. */
const NAME_COMPATIBLE_RE = /\baac[. 0-9]*\b|\bmp3\b|\bflac\b|\bopus\b|\b(?:[lp]?pcm)\b/i;

export interface AudioCompatInfo {
  compat: AudioCompat;
  /** What the audio is, as far as the data goes: the engine's enum value, a
   * release-name token, or null when nothing reports a codec. */
  label: string | null;
}

/** Classify one stream's audio from engine data (never guessed). */
export function audioCompat(stream: Stream): AudioCompatInfo {
  const engineAudio = stream.audio;
  if (engineAudio) {
    if (ENGINE_INCOMPATIBLE.has(engineAudio)) return { compat: "incompatible", label: engineAudio };
    if (ENGINE_COMPATIBLE.has(engineAudio)) return { compat: "compatible", label: engineAudio };
    return { compat: "unknown", label: engineAudio };
  }
  const name = stream.name;
  const bad = NAME_INCOMPATIBLE_RE.exec(name);
  if (bad) {
    return { compat: "incompatible", label: bad[0].replace(/[. ]+$/, "").toUpperCase() };
  }
  const good = NAME_COMPATIBLE_RE.exec(name);
  if (good) {
    return { compat: "compatible", label: good[0].replace(/[. ]+$/, "").toUpperCase() };
  }
  return { compat: "unknown", label: null };
}

/** Sort weight: known-good audio first, then unknown, then known-bad. */
export const COMPAT_RANK: Record<AudioCompat, number> = {
  compatible: 0,
  unknown: 1,
  incompatible: 2,
};
