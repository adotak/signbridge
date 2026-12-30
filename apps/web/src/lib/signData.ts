/** Loads the recorded signs once and shares them between the avatar, dictionary and recogniser. */
import { MotionLibrary } from "@signbridge/avatar";
import type { SignScript, Token } from "@signbridge/sign-core";
import { decodeTemplates, SignMatcher, type TemplateIndex } from "@signbridge/recognition";
import { ownDescriptors, ownMotion, readOwnSigns, type OwnSign } from "./ownSigns";

export type SignLang = "PSL" | "ASL";

export interface DictionarySign {
  clip_id: string;
  duration_ms: number;
  category: string;
  letter?: string;
  en: string[];
  ur: string[];
  /** File name of the original video when it differs from the clip id. */
  video?: string;
}

const BASE = "/signs";
/** Sign languages that ship with recordings. Others can only spell, plus what the user adds. */
export const RECORDED: readonly SignLang[] = ["PSL"];

const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    p.catch(() => cache.delete(key)); // allow another try after a network error
    cache.set(key, p);
  }
  return p;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export function loadDictionary(): Promise<DictionarySign[]> {
  return once("dictionary", async () =>
    getJson<{ signs: DictionarySign[] }>(`${BASE}/psl.clips.json`).then((d) => d.signs),
  );
}

export async function loadLibrary(lang: SignLang): Promise<MotionLibrary> {
  const library = await once(`library:${lang}`, async () =>
    RECORDED.includes(lang) ? MotionLibrary.load(BASE, lang) : MotionLibrary.empty(lang),
  );
  for (const s of readOwnSigns(lang)) library.add(s.id, ownMotion(s));
  return library;
}

/** A fresh matcher holding the dictionary plus the user's own signs. */
export async function loadMatcher(lang: SignLang): Promise<SignMatcher> {
  const recorded = RECORDED.includes(lang)
    ? await once(`templates:${lang}`, async () => {
        const base = `${BASE}/${lang.toLowerCase()}.templates`;
        const [index, bin] = await Promise.all([
          getJson<TemplateIndex>(`${base}.json`),
          fetch(`${base}.bin`).then((r) => r.arrayBuffer()),
        ]);
        return decodeTemplates(index, new Uint8Array(bin));
      })
    : [];
  const own = readOwnSigns(lang).flatMap((s) =>
    ownDescriptors(s).map((descriptor) => ({ id: s.id, descriptor, own: true })),
  );
  return new SignMatcher([...recorded, ...own]);
}

const plain = (w: string) => w.trim().toLowerCase();

/** Swap in the user's own signs, which win over the dictionary and over spelling. */
export function applyOwnSigns(script: SignScript, own: OwnSign[]): SignScript {
  if (own.length === 0) return script;
  const byWord = new Map(
    own.flatMap((s) => [s.word, s.urdu].filter(Boolean).map((w) => [plain(w!), s])),
  );
  const swap = (t: Token): Token => {
    const words =
      t.type === "sign"
        ? [t.source_word, t.gloss.replaceAll("-", " ")]
        : [t.source_word, t.type === "number" ? t.value : t.text];
    const hit = words.map((w) => (w ? byWord.get(plain(w)) : undefined)).find(Boolean);
    if (!hit) return t;
    return {
      type: "sign",
      gloss: hit.word.toUpperCase(),
      clip_id: hit.id,
      duration_ms: hit.durationMs,
      source_word: words[0] ?? hit.word,
      confidence: 1,
    };
  };
  return {
    ...script,
    segments: script.segments.map((seg) => ({ ...seg, tokens: seg.tokens.map(swap) })),
  };
}

const SKIP = new Set(
  "a an the am is are was were be been being do does did to of ہے ہیں ہوں کا کی کے کو نے".split(
    " ",
  ),
);

/**
 * Word-by-word translation in the browser, for when the SignBridge server can't be reached. It finds
 * the same recorded signs but does not adjust word order or read Roman Urdu.
 */
export async function translateLocally(text: string, lang: SignLang): Promise<SignScript> {
  const byWord = new Map<string, DictionarySign>();
  if (lang === "PSL") {
    for (const s of await loadDictionary()) {
      for (const w of [...s.en, ...s.ur]) if (!byWord.has(w)) byWord.set(w, s);
    }
  }
  const words = text.toLowerCase().match(/\d+(?:\.\d+)?|[\p{L}\p{M}'’]+/gu) ?? [];
  const tokens: Token[] = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(4, words.length - i);
    while (n > 0 && !byWord.has(words.slice(i, i + n).join(" "))) n--;
    const phrase = words.slice(i, i + Math.max(1, n)).join(" ");
    const sign = byWord.get(phrase);
    i += Math.max(1, n);
    if (SKIP.has(phrase)) continue;
    if (/^\d/.test(phrase)) tokens.push({ type: "number", value: phrase, confidence: 1 });
    else if (sign) {
      tokens.push({
        type: "sign",
        gloss: phrase.toUpperCase(),
        clip_id: sign.clip_id,
        duration_ms: sign.duration_ms,
        source_word: phrase,
        confidence: 0.8,
      });
    } else {
      tokens.push({
        type: "fingerspell",
        text: phrase.toUpperCase(),
        source_word: phrase,
        confidence: 1,
      });
    }
  }
  return {
    version: "1.0",
    sign_language: lang,
    source: { lang: "auto", text },
    segments: tokens.length
      ? [
          {
            id: "local_1",
            tokens,
            nms: [],
            sentence_type: /[?؟]\s*$/.test(text) ? "yes_no_question" : "statement",
          },
        ]
      : [],
  };
}

/** The original video of a recording, hosted by the dataset. */
export function signerVideoUrl(sign: DictionarySign): string {
  const file =
    sign.video ?? `${sign.clip_id.replace(/[^A-Za-z0-9._-]+/g, ".").replace(/\.$/, "")}.mp4`;
  return `https://github.com/sign-language-translator/sign-language-datasets/releases/download/v0.0.2/${file}`;
}
