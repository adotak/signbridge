import type { SignScript } from "@signbridge/sign-core";
import type { SignLanguageCode } from "./types";

const DROP_WORDS = new Set([
  "a",
  "an",
  "the",
  "am",
  "is",
  "are",
  "was",
  "were",
  "be",
  "to",
  "of",
  "do",
  "does",
  "did",
]);

/**
 * Local fallback text -> SignScript converter used when offline or in Private Mode.
 * Produces valid SignScript tokens with fingerspelling for long/unfamiliar words.
 */
export function offlineTextToSignScript(
  text: string,
  signLanguage: SignLanguageCode,
  tStart?: number,
  tEnd?: number,
): SignScript {
  const words =
    text
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\bcan't\b/gi, "can not")
      .replace(/\bwon't\b/gi, "will not")
      .replace(/n't\b/gi, " not")
      .match(/[0-9]+\.[0-9]+|[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const tokens = words
    .filter((w) => !DROP_WORDS.has(w.toLowerCase()))
    .map((w) =>
      /^[0-9]+(\.[0-9]+)?$/.test(w)
        ? ({ type: "number", value: w, confidence: 1 } as const)
        : w.length > 7 || !/^[A-Za-z0-9]+$/.test(w)
          ? ({ type: "fingerspell", text: w.toUpperCase(), confidence: 1 } as const)
          : ({ type: "sign", gloss: w.toUpperCase(), sign_id: null, confidence: 0.7 } as const),
    );
  const isQ = text.trim().match(/[?؟]$/) !== null;
  return {
    version: "1.0",
    sign_language: signLanguage,
    source: {
      lang: "en",
      text,
      ...(tStart !== undefined ? { t_start: tStart } : {}),
      ...(tEnd !== undefined ? { t_end: tEnd } : {}),
    },
    segments: [
      {
        id: `ext_${Math.round((tStart ?? 0) * 100)}`,
        tokens,
        nms: isQ
          ? [
              {
                track: "brows",
                action: "raise",
                from_token: 0,
                to_token: Math.max(0, tokens.length - 1),
              },
            ]
          : [],
        sentence_type: isQ ? "yes_no_question" : "statement",
      },
    ],
  };
}
