/** Recognised signs -> readable text. Reorders at most a question word and never adds content. */
export interface SignWord {
  en: string;
  ur: string;
  /** Set for fingerspelled letters, which join up into one word. */
  letter?: string | undefined;
}

const QUESTION_EN = new Set(["what", "where", "who", "whom", "when", "why", "how", "which"]);
const QUESTION_UR = /^(کیا|کون|کہاں|کب|کیوں|کیسا|کیسے|کیسی|کس|کتنا|کتنے|کونسا)$/;

/** Fixed questions whose English word order would otherwise be unclear. */
const PHRASES: Record<string, string> = {
  "you name what": "What is your name?",
  "your name what": "What is your name?",
  "you of name what is": "What is your name?",
  "you how": "How are you?",
  "help me": "Help me.",
};

const ARABIC = /[\u0600-\u06ff]/;

/** Ends a spelled word, so the next letters start a new one. */
export const WORD_BREAK: SignWord = { en: " ", ur: " " };

export function signsToText(words: readonly SignWord[], lang: "en" | "ur"): string {
  const out: string[] = [];
  let spelled = "";
  const flush = () => {
    if (spelled)
      out.push(ARABIC.test(spelled) ? spelled : spelled[0] + spelled.slice(1).toLowerCase());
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

  if (lang === "ur") return out.join(" ") + (out.some((w) => QUESTION_UR.test(w)) ? "؟" : "۔");

  const phrase = PHRASES[out.join(" ").toLowerCase()];
  if (phrase) return phrase;
  const last = out[out.length - 1]!.toLowerCase();
  const isQuestion = out.some((w) => QUESTION_EN.has(w.toLowerCase()));
  if (out.length > 1 && QUESTION_EN.has(last)) out.unshift(out.pop()!);
  const text = out.map((w) => (/^(i|me)$/i.test(w) && w === out[0] ? "I" : w)).join(" ");
  return text[0]!.toUpperCase() + text.slice(1) + (isQuestion ? "?" : ".");
}
