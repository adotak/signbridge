/** Signs the user recorded. They are kept in this browser and are never uploaded. */
import {
  decodeMotion,
  encodeMotion,
  FRAME_BYTES,
  FRAME_BYTES_V1,
  type Motion,
} from "@signbridge/avatar";
import type { Descriptor } from "@signbridge/recognition";

export interface OwnSign {
  id: string;
  lang: string;
  /** What the sign means, in the language it is read out in. */
  word: string;
  urdu?: string;
  durationMs: number;
  fps: number;
  /** Missing on signs saved before faces were recorded. */
  frameBytes?: number;
  /** Base64: avatar motion, and one descriptor per recorded example. */
  motion: string;
  examples: string[];
}

const KEY = "signbridge.ownSigns.v1";
const QUANT = 42;
/** Used when the browser refuses storage (private windows); lasts until the page closes. */
let memory: OwnSign[] | null = null;

const toBase64 = (bytes: Uint8Array) =>
  btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function isOwnSign(v: unknown): v is OwnSign {
  const s = v as OwnSign;
  return (
    typeof s === "object" &&
    s !== null &&
    [s.id, s.lang, s.word, s.motion].every((x) => typeof x === "string") &&
    [s.durationMs, s.fps].every((x) => typeof x === "number" && x > 0) &&
    Array.isArray(s.examples) &&
    s.examples.every((e) => typeof e === "string")
  );
}

function readAll(): OwnSign[] {
  if (memory) return memory;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isOwnSign) : [];
  } catch {
    return [];
  }
}

function writeAll(signs: OwnSign[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(signs));
    memory = null;
  } catch {
    memory = signs;
  }
}

export function readOwnSigns(lang: string): OwnSign[] {
  return readAll().filter((s) => s.lang === lang);
}

export function saveOwnSign(input: {
  lang: string;
  word: string;
  urdu?: string;
  motion: Motion;
  descriptors: Descriptor[];
}): OwnSign {
  const word = input.word.trim();
  const sign: OwnSign = {
    id: `own:${input.lang}:${word.toLowerCase()}`,
    lang: input.lang,
    word,
    ...(input.urdu?.trim() ? { urdu: input.urdu.trim() } : {}),
    durationMs: Math.round(((input.motion.frames - 1) / input.motion.fps) * 1000),
    fps: input.motion.fps,
    frameBytes: FRAME_BYTES,
    motion: toBase64(encodeMotion(input.motion)),
    examples: input.descriptors.map((d) =>
      toBase64(
        new Uint8Array(
          Int8Array.from(d, (v) => Math.max(-127, Math.min(127, Math.round(v * QUANT)))).buffer,
        ),
      ),
    ),
  };
  writeAll([...readAll().filter((s) => s.id !== sign.id), sign]);
  return sign;
}

export function deleteOwnSign(id: string): void {
  writeAll(readAll().filter((s) => s.id !== id));
}

export const ownMotion = (s: OwnSign): Motion =>
  decodeMotion(fromBase64(s.motion), s.fps, s.frameBytes ?? FRAME_BYTES_V1);

export const ownDescriptors = (s: OwnSign): Descriptor[] =>
  s.examples.map((e) => Float32Array.from(new Int8Array(fromBase64(e).buffer), (v) => v / QUANT));

export function exportOwnSigns(): string {
  return JSON.stringify({ format: "signbridge-signs", version: 1, signs: readAll() });
}

/** Adds signs from a file made by `exportOwnSigns`. Returns how many were added. */
export function importOwnSigns(json: string): number {
  const doc = JSON.parse(json) as { format?: string; signs?: unknown[] };
  if (doc.format !== "signbridge-signs" || !Array.isArray(doc.signs)) throw new Error("format");
  const incoming = doc.signs.filter(isOwnSign);
  const ids = new Set(incoming.map((s) => s.id));
  writeAll([...readAll().filter((s) => !ids.has(s.id)), ...incoming]);
  return incoming.length;
}
