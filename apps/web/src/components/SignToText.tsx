"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  describeSign,
  signsToText,
  WORD_BREAK,
  type Descriptor,
  type SignMatcher,
  type SignWord,
} from "@signbridge/recognition";
import { LiveRegion, Toggle } from "@signbridge/ui";
import { useSignCamera } from "@/hooks/useSignCamera";
import { readOwnSigns } from "@/lib/ownSigns";
import { loadDictionary, loadLibrary, loadMatcher, RECORDED, type SignLang } from "@/lib/signData";
import { speak, type TextLang } from "@/lib/speech";
import { CameraView } from "./CameraView";
import { Chip, Icon, Panel, PillButton, Segmented } from "./controls";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const LATIN = /^[A-Z]$/;

type Mode = "words" | "letters";
interface KnownSign extends SignWord {
  /** Letters differ by script: the same handshape is "B" and "ب". */
  latin?: string | undefined;
  arabic?: string | undefined;
}
interface Item {
  key: number;
  id: string;
}
interface LastSign {
  descriptor: Descriptor;
  candidates: string[];
  /** Key of the item that was added for it, or null while SignBridge isn't sure. */
  added: number | null;
}

async function loadKnown(lang: SignLang): Promise<Map<string, KnownSign>> {
  const known = new Map<string, KnownSign>();
  if (RECORDED.includes(lang)) {
    const [dictionary, library] = await Promise.all([loadDictionary(), loadLibrary(lang)]);
    for (const s of dictionary) {
      const word = { en: s.en[0] ?? s.ur[0] ?? "", ur: s.ur[0] ?? s.en[0] ?? "" };
      known.set(s.clip_id, {
        ...word,
        latin: s.letter && LATIN.test(s.letter) ? s.letter : undefined,
      });
    }
    for (const [ch, id] of Object.entries(library.index.letters)) {
      const k = known.get(id);
      if (k && !LATIN.test(ch)) k.arabic ??= ch;
    }
  }
  for (const s of readOwnSigns(lang)) known.set(s.id, { en: s.word, ur: s.urdu ?? s.word });
  return known;
}

/** Camera signing in, text and speech out. */
export function SignToText({
  lang,
  compact = false,
  onSend,
}: {
  lang: SignLang;
  compact?: boolean;
  /** Shows a send button, e.g. in a call, and leaves speaking to the other side. */
  onSend?: (text: string, signs: string) => void;
}) {
  const t = useTranslations("toText");
  const locale = useLocale();
  const [out, setOut] = useState<TextLang>(locale === "ur" ? "ur" : "en");
  const [mode, setMode] = useState<Mode>("words");
  const [items, setItems] = useState<Item[]>([]);
  const [last, setLast] = useState<LastSign | null>(null);
  const [aloud, setAloud] = useState(!onSend);
  const [share, setShare] = useState(false);
  const [notice, setNotice] = useState("");
  const [known, setKnown] = useState<Map<string, KnownSign>>(new Map());
  const matcher = useRef<SignMatcher | null>(null);
  const nextKey = useRef(1);

  useEffect(() => {
    let stale = false;
    setItems([]);
    setLast(null);
    matcher.current = null;
    Promise.all([loadMatcher(lang), loadKnown(lang)])
      .then(([m, k]) => {
        if (stale) return;
        matcher.current = m;
        setKnown(k);
        setNotice(m.size === 0 ? t("noSigns") : "");
      })
      .catch(() => !stale && setNotice(t("dataFailed")));
    return () => {
      stale = true;
    };
  }, [lang, t]);

  const letterOf = useCallback(
    (k: KnownSign | undefined) => (out === "ur" ? k?.arabic : k?.latin),
    [out],
  );
  const wordFor = useCallback(
    (id: string): SignWord => {
      if (id === "break") return WORD_BREAK;
      const k = known.get(id);
      const letter = letterOf(k);
      // A letter sign can also be a word ("K" is Karachi), so only treat it as a letter if it has none.
      if (k && letter && (mode === "letters" || !k.en)) return { en: letter, ur: letter, letter };
      return k ?? { en: id, ur: id };
    },
    [known, letterOf, mode],
  );
  // Words keep the meaning they had when they were signed, even if the mode changes later.
  const [meaning, setMeaning] = useState<Map<number, SignWord>>(new Map());
  const label = (w: SignWord) =>
    w === WORD_BREAK ? "␣" : out === "ur" ? w.ur || w.en : w.en || w.ur;

  const say = useCallback(
    (text: string) => setNotice(speak(text, out) || !text ? "" : t("noVoice")),
    [out, t],
  );

  const add = useCallback(
    (id: string): number => {
      const key = nextKey.current++;
      const word = wordFor(id);
      setItems((p) => [...p.slice(-59), { key, id }]);
      setMeaning((m) => new Map(m).set(key, word));
      if (aloud && word !== WORD_BREAK) say(out === "ur" ? word.ur : word.en);
      return key;
    },
    [wordFor, aloud, say, out],
  );

  const camera = useSignCamera((segment, aspect) => {
    const m = matcher.current;
    const descriptor = m && describeSign(segment.frames, aspect);
    if (!m || !descriptor) return;
    const result = m.recognize(descriptor, {
      allow: (id) => {
        const k = known.get(id);
        const isLetter = letterOf(k) !== undefined;
        return mode === "letters" ? isLetter : Boolean(k?.en || k?.ur);
      },
    });
    const candidates = result.matches.map((x) => x.id);
    if (candidates.length === 0) return;
    setNotice("");
    setLast({ descriptor, candidates, added: result.accepted ? add(candidates[0]!) : null });
  });

  /** The signer says which sign it really was. It is remembered until the page closes. */
  const choose = (id: string) => {
    if (!last) return;
    matcher.current?.add([{ id, descriptor: last.descriptor, own: true }]);
    if (last.added === null) {
      setLast({ ...last, added: add(id) });
    } else {
      const key = last.added;
      const word = wordFor(id);
      setItems((p) => p.map((x) => (x.key === key ? { key, id } : x)));
      setMeaning((m) => new Map(m).set(key, word));
      if (aloud) say(out === "ur" ? word.ur : word.en);
    }
    if (share) void sendCorrection(last.candidates[0]!, id);
  };

  const sentence = useMemo(
    () =>
      signsToText(
        items.map((i) => meaning.get(i.key) ?? { en: i.id, ur: i.id }),
        out,
      ),
    [items, meaning, out],
  );
  const signed = items
    .map((i) => meaning.get(i.key))
    .filter((w): w is SignWord => w !== undefined && w !== WORD_BREAK)
    .map(label);
  const lastId = last?.added !== null ? items.find((i) => i.key === last?.added)?.id : undefined;

  return (
    <div className={compact ? "flex flex-col gap-4" : "grid gap-5 lg:grid-cols-2"}>
      <Panel>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Segmented<Mode>
            label={t("mode")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "words", label: t("words") },
              { value: "letters", label: t("letters") },
            ]}
          />
          <Segmented<TextLang>
            label={t("outputLanguage")}
            value={out}
            onChange={setOut}
            options={[
              { value: "en", label: "English" },
              { value: "ur", label: "اردو" },
            ]}
          />
        </div>
        <CameraView camera={camera} />
        {!compact ? (
          <p className="mt-4 text-sm text-[var(--sb-muted)]">
            {mode === "letters" ? t("tipLetters") : t("tipWords")}
          </p>
        ) : null}
      </Panel>

      <Panel>
        <div className="flex h-full flex-col gap-4">
          <h2 className="text-lg font-bold">{t("result")}</h2>
          <p
            data-testid="recognized-sentence"
            dir="auto"
            lang={out}
            className={`min-h-28 rounded-2xl bg-[var(--sb-bg)] p-4 text-3xl leading-snug ${sentence ? "font-bold" : "text-xl text-[var(--sb-muted)]"}`}
          >
            {sentence || t("waiting")}
          </p>
          {signed.length > 1 ? (
            // The sentence adds small words, so always show what was really signed.
            <p className="text-sm text-[var(--sb-muted)]" data-testid="as-signed">
              {t("asSigned")} <bdi>{signed.join(" · ")}</bdi>
            </p>
          ) : null}

          {last ? (
            <div
              data-testid="candidates"
              className={`rounded-2xl p-4 ${last.added === null ? "bg-[var(--sb-warn-bg)]" : "bg-[var(--sb-surface-soft)]"}`}
            >
              <p className="mb-2 font-semibold">
                {last.added === null ? t("unsure") : t("correct")}
              </p>
              <div className="flex flex-wrap gap-2">
                {last.candidates.map((id) => (
                  <Chip key={id} active={id === lastId} onClick={() => choose(id)}>
                    <bdi>{label(wordFor(id))}</bdi>
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {onSend ? (
              <PillButton
                disabled={!sentence}
                onClick={() => {
                  onSend(sentence, signed.join(" "));
                  setItems([]);
                  setLast(null);
                }}
              >
                {t("send")}
              </PillButton>
            ) : null}
            <PillButton
              variant={onSend ? "secondary" : "primary"}
              disabled={!sentence}
              onClick={() => say(sentence)}
            >
              <Icon name="speaker" /> {t("speak")}
            </PillButton>
            {mode === "letters" ? (
              <PillButton variant="secondary" disabled={!items.length} onClick={() => add("break")}>
                {t("space")}
              </PillButton>
            ) : null}
            <PillButton
              variant="secondary"
              disabled={!items.length}
              onClick={() => {
                setItems((p) => p.slice(0, -1));
                setLast(null);
              }}
            >
              <Icon name="undo" /> {t("undo")}
            </PillButton>
            <PillButton
              variant="secondary"
              disabled={!items.length}
              onClick={() => {
                setItems([]);
                setLast(null);
              }}
            >
              <Icon name="trash" /> {t("clear")}
            </PillButton>
          </div>
          <Toggle label={t("aloud")} checked={aloud} onChange={setAloud} />
          {!compact ? (
            <Toggle
              label={t("share")}
              description={t("shareNote")}
              checked={share}
              onChange={setShare}
            />
          ) : null}
          {notice ? (
            <p role="status" className="text-sm font-semibold text-[var(--sb-warn)]">
              {notice}
            </p>
          ) : null}
        </div>
      </Panel>
      <LiveRegion message={last?.added === null ? t("unsure") : sentence} />
    </div>
  );

  async function sendCorrection(predicted: string, corrected: string) {
    const name = (id: string) => (known.get(id)?.en || id).slice(0, 120);
    try {
      const auth = await fetch(`${API_URL}/v1/auth/guest`, { method: "POST" });
      const { access_token } = (await auth.json()) as { access_token: string };
      await fetch(`${API_URL}/v1/sign-recognition/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${access_token}` },
        body: JSON.stringify({
          predicted_gloss: name(predicted),
          confidence: 0,
          user_correction: name(corrected),
          correction_consented: true,
        }),
      });
    } catch {
      // Sharing is optional; the correction already works on this device.
    }
  }
}
