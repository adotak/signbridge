/** Recognised signs -> readable text. Adds small grammar words at most, never content. */
import { englishSentence, urduSentence } from "./grammar.js";

export interface SignWord {
  en: string;
  ur: string;
  /** Set for fingerspelled letters, which join up into one word. */
  letter?: string | undefined;
}

const QUESTION_EN = new Set(["what", "where", "who", "whom", "when", "why", "how", "which"]);
const QUESTION_UR = /^(کیا|کون|کہاں|کب|کیوں|کیسا|کیسے|کیسی|کس|کتنا|کتنے|کونسا)$/;

const ARABIC = /[\u0600-\u06ff]/;

/** Ends a spelled word, so the next letters start a new one. */
export const WORD_BREAK: SignWord = { en: " ", ur: " " };

export function signsToText(words: readonly SignWord[], lang: "en" | "ur"): string {
  const out: string[] = [];
  const spelledOut = new Set<string>(); // names keep their capital
  let spelled = "";
  const flush = () => {
    if (spelled) {
      const word = ARABIC.test(spelled) ? spelled : spelled[0] + spelled.slice(1).toLowerCase();
      spelledOut.add(word);
      out.push(word);
    }
    spelled = "";
  };
  for (const w of words) {
    if (w.letter) {
      spelled += w.letter;
      continue;
    }
    flush();
    if (w === WORD_BREAK) continue;
    out.push(lang === "ur" ? w.ur || w.en : w.en || w.ur);
  }
  flush();
  if (out.length === 0) return "";

  const natural =
    lang === "ur"
      ? urduSentence(out)
      : englishSentence(out.map((w) => (spelledOut.has(w) ? w : w.toLowerCase())));
  if (natural) return natural;

  if (lang === "ur") return out.join(" ") + (out.some((w) => QUESTION_UR.test(w)) ? "؟" : "۔");

  const last = out[out.length - 1]!.toLowerCase();
  const isQuestion = out.some((w) => QUESTION_EN.has(w.toLowerCase()));
  if (out.length > 1 && QUESTION_EN.has(last)) out.unshift(out.pop()!);
  const text = out.map((w) => (/^(i|me)$/i.test(w) && w === out[0] ? "I" : w)).join(" ");
  return text[0]!.toUpperCase() + text.slice(1) + (isQuestion ? "?" : ".");
}
