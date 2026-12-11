/**
 * Fingerspelling engine (shared TS).
 *
 * Converts a word into a sequence of per-letter handshape events. Timing is tuned so that a
 * 6-letter word takes ~1.5 s at speed 1.0 (spec: 1.2–2 s), with a slightly longer hold on the
 * final letter and a small extra transition on repeated letters (a "bounce"/slide in most
 * manual alphabets).
 */

export type ManualAlphabet = "one_handed_latin" | "two_handed_latin" | "psl_urdu";

export interface FingerspellLetter {
  /** Uppercase letter, or digit. */
  char: string;
  /** Handshape key used by the avatar pose library, e.g. `ASL_A`. */
  handshape: string;
  /** Start offset relative to the start of the word, in ms. */
  offsetMs: number;
  durationMs: number;
  /** True when the letter repeats the previous one (needs a bounce/slide). */
  repeated: boolean;
}

export interface FingerspellPlan {
  text: string;
  letters: FingerspellLetter[];
  totalMs: number;
}

export const BASE_LETTER_MS = 230;
export const FINAL_HOLD_MS = 120;
export const REPEAT_EXTRA_MS = 80;

/** Letters of the Urdu/Pashto manual alphabets (Arabic script). */
const ARABIC_LETTER = /^[\u0620-\u064a\u066e-\u06d3]$/;
/** Characters supported by Latin manual alphabets (ASL/PSL Latin). */
const LATIN = /^[A-Z]$/;
const DIGIT = /^[0-9]$/;

export function normalizeForFingerspelling(word: string): string {
  return word
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC") // recompose Urdu letters such as ئ that NFKD splits
    .toUpperCase()
    .replace(/آ/g, "ا")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[^A-Z0-9\u0620-\u063f\u0641-\u064a\u066e\u066f\u0671-\u06d3]/g, "");
}

export function planFingerspelling(
  word: string,
  opts: { signLanguage: string; speed?: number } = { signLanguage: "ASL" },
): FingerspellPlan {
  const speed = clampSpeed(opts.speed ?? 1);
  const text = normalizeForFingerspelling(word);
  const prefix = opts.signLanguage.toUpperCase();
  const letters: FingerspellLetter[] = [];
  let offset = 0;
  let prev = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    const arabic = ARABIC_LETTER.test(ch);
    if (!LATIN.test(ch) && !DIGIT.test(ch) && !arabic) continue;
    const repeated = ch === prev;
    let dur = BASE_LETTER_MS + (repeated ? REPEAT_EXTRA_MS : 0);
    if (i === text.length - 1) dur += FINAL_HOLD_MS;
    dur = Math.round(dur / speed);
    letters.push({
      char: ch,
      handshape: `${prefix}_${DIGIT.test(ch) ? "NUM_" : arabic ? "UR_" : ""}${ch}`,
      offsetMs: offset,
      durationMs: dur,
      repeated,
    });
    offset += dur;
    prev = ch;
  }
  return { text, letters, totalMs: offset };
}

export function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  return Math.min(1.5, Math.max(0.5, speed));
}
