"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SignScript, Token } from "@signbridge/sign-core";
import { LiveRegion, Toggle } from "@signbridge/ui";
import { applyOwnSigns, translateLocally, type SignLang } from "@/lib/signData";
import { readOwnSigns } from "@/lib/ownSigns";
import { canListen, listen, type TextLang } from "@/lib/speech";
import { isSpelled, SignStage, SKINS, tokenText, type AvatarLook, type Skin } from "./SignStage";
import { Chip, Icon, Panel, PillButton, Segmented } from "./controls";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const EXAMPLES = [
  "What is your name?",
  "I need a doctor",
  "آپ کا نام کیا ہے؟",
  "mujhe madad chahiye",
  "My mother is sick",
] as const;

async function translate(
  text: string,
  lang: SignLang,
): Promise<{ script: SignScript; local: boolean }> {
  try {
    const res = await fetch(`${API_URL}/v1/translate/text-to-sign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, sign_language: lang, source_lang: "auto" }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { script: (await res.json()) as SignScript, local: false };
  } catch {
    return { script: await translateLocally(text, lang), local: true };
  }
}

/** Written or spoken language in, signing avatar out. */
export function TextToSign({ lang, compact = false }: { lang: SignLang; compact?: boolean }) {
  const t = useTranslations("toSign");
  const s = useTranslations("stage");
  const locale = useLocale();
  const [text, setText] = useState("");
  const [micLang, setMicLang] = useState<TextLang>(locale === "ur" ? "ur" : "en");
  const [listening, setListening] = useState(false);
  const [hasMic, setHasMic] = useState(false);
  const [script, setScript] = useState<SignScript | null>(null);
  /** Set while one word is replayed on its own. */
  const [single, setSingle] = useState<Token | null>(null);
  const [playId, setPlayId] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [slow, setSlow] = useState(false);
  const [look, setLook] = useState<AvatarLook>({ skin: "medium", highlightHands: false });
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const request = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHasMic(canListen());
    return () => stopRef.current?.();
  }, []);

  const sign = async (input: string) => {
    const clean = input.trim();
    if (!clean) return;
    const id = ++request.current;
    setBusy(true);
    try {
      const { script: raw, local } = await translate(clean, lang);
      if (id !== request.current) return; // something newer was typed or said
      setScript(applyOwnSigns(raw, readOwnSigns(lang)));
      setSingle(null);
      setPlayId((n) => n + 1);
      setNotice(local ? t("simpleMode") : "");
      // On a phone the avatar sits below the text box; bring it into view.
      if (window.matchMedia?.("(max-width: 1023px)").matches) {
        stageRef.current?.scrollIntoView({ block: "center" });
      }
    } catch {
      if (id === request.current) setNotice(t("failed"));
    } finally {
      if (id === request.current) setBusy(false);
    }
  };

  // Sign the same words again when the sign language changes.
  const lastLang = useRef(lang);
  useEffect(() => {
    if (lastLang.current === lang) return;
    lastLang.current = lang;
    if (script) void sign(script.source.text);
  });

  const toggleMic = () => {
    if (listening) {
      stopRef.current?.();
      setListening(false);
      return;
    }
    setListening(true);
    setNotice("");
    stopRef.current = listen(micLang === "ur" ? "ur-PK" : "en-US", {
      text: (heard, final) => {
        setText(heard);
        if (final) void sign(heard);
      },
      end: (error) => {
        setListening(false);
        if (error === "not-allowed" || error === "service-not-allowed") setNotice(t("micBlocked"));
        else if (error === "no-speech") setNotice(t("micQuiet"));
        else if (error && error !== "aborted") setNotice(t("micFailed"));
      },
    });
  };

  const tokens: Token[] = script?.segments.flatMap((seg) => seg.tokens) ?? [];
  const spelled = tokens.filter(isSpelled).length;

  const playing = useMemo<SignScript | null>(
    () =>
      script && single
        ? {
            ...script,
            segments: [{ id: "one", tokens: [single], nms: [], sentence_type: "statement" }],
          }
        : script,
    [script, single],
  );
  const play = (token: Token | null) => {
    setSingle(token);
    setPlayId((n) => n + 1);
  };

  return (
    <div className={compact ? "flex flex-col gap-4" : "grid gap-5 lg:grid-cols-2"}>
      <Panel>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sign(text);
          }}
          className="flex h-full flex-col gap-4"
        >
          <label htmlFor="to-sign-text" className="text-lg font-bold">
            {t("label")}
          </label>
          <textarea
            id="to-sign-text"
            dir="auto"
            rows={compact ? 2 : 5}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sign(text);
              }
            }}
            placeholder={t("placeholder")}
            className="w-full flex-1 resize-none rounded-2xl border border-[var(--sb-control)] bg-[var(--sb-bg)] p-4 text-xl leading-relaxed placeholder:text-[var(--sb-muted)]"
          />
          <div className="flex flex-wrap items-center gap-3">
            <PillButton type="submit" disabled={busy || !text.trim()}>
              <Icon name="hand" /> {busy ? t("working") : t("submit")}
            </PillButton>
            {hasMic ? (
              <>
                <PillButton
                  variant={listening ? "danger" : "secondary"}
                  onClick={toggleMic}
                  pressed={listening}
                >
                  <Icon name="mic" /> {listening ? t("stopMic") : t("startMic")}
                </PillButton>
                <Segmented<TextLang>
                  label={t("micLanguage")}
                  value={micLang}
                  onChange={setMicLang}
                  options={[
                    { value: "en", label: "English" },
                    { value: "ur", label: "اردو" },
                  ]}
                />
              </>
            ) : (
              <p className="text-sm text-[var(--sb-muted)]">{t("noMic")}</p>
            )}
          </div>
          {!compact ? (
            <div>
              <p className="mb-2 text-sm font-semibold text-[var(--sb-muted)]">{t("examples")}</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((x) => (
                  <Chip
                    key={x}
                    onClick={() => {
                      setText(x);
                      void sign(x);
                    }}
                  >
                    <bdi>{x}</bdi>
                  </Chip>
                ))}
              </div>
            </div>
          ) : null}
        </form>
      </Panel>

      <Panel>
        <div ref={stageRef}>
          <SignStage
            lang={lang}
            script={playing}
            playId={playId}
            speed={slow ? 0.6 : 1}
            look={look}
            onToken={setActive}
          >
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <PillButton variant="secondary" disabled={!script} onClick={() => play(null)}>
                <Icon name="replay" /> {t("replay")}
              </PillButton>
              <PillButton
                variant="secondary"
                pressed={slow}
                onClick={() => {
                  setSlow((v) => !v);
                  if (script) setPlayId((n) => n + 1);
                }}
              >
                {t("slow")}
              </PillButton>
              <details className="relative">
                <summary className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 font-semibold text-[var(--sb-accent-strong)]">
                  {t("avatarOptions")}
                </summary>
                <div className="absolute end-0 z-10 mt-1 flex w-72 flex-col gap-4 rounded-2xl border border-[var(--sb-border)] bg-[var(--sb-surface)] p-4 shadow-xl">
                  <Toggle
                    label={t("highlightHands")}
                    checked={look.highlightHands}
                    onChange={(v) => setLook((l) => ({ ...l, highlightHands: v }))}
                  />
                  <fieldset>
                    <legend className="mb-2 font-semibold">{t("skinTone")}</legend>
                    <div className="flex gap-2">
                      {(Object.keys(SKINS) as Skin[]).map((k) => (
                        <button
                          key={k}
                          type="button"
                          aria-label={s(`skins.${k}`)}
                          aria-pressed={look.skin === k}
                          onClick={() => setLook((l) => ({ ...l, skin: k }))}
                          style={{ backgroundColor: SKINS[k] }}
                          className={`h-11 w-11 rounded-full border-4 ${look.skin === k ? "border-[var(--sb-accent)]" : "border-[var(--sb-surface)]"}`}
                        />
                      ))}
                    </div>
                  </fieldset>
                </div>
              </details>
            </div>
          </SignStage>
        </div>

        {tokens.length > 0 ? (
          <div className="mt-4">
            <ol
              className="flex flex-wrap gap-2"
              aria-label={t("signOrder")}
              data-testid="sign-tokens"
            >
              {tokens.map((token, i) => (
                <li key={i}>
                  <Chip
                    active={!single && active === i}
                    dashed={isSpelled(token)}
                    onClick={() => play(token)}
                    title={t("playWord")}
                  >
                    <bdi>{tokenText(token)}</bdi>
                    {isSpelled(token) ? <span className="sr-only"> {s("spelled")}</span> : null}
                  </Chip>
                </li>
              ))}
            </ol>
            {spelled > 0 ? (
              <p className="mt-3 text-sm text-[var(--sb-muted)]">
                {lang === "PSL" ? t("spelledNote", { count: spelled }) : t("aslNote")}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="mt-4 text-[var(--sb-muted)]">{t("empty")}</p>
        )}
        {notice ? (
          <p role="status" className="mt-3 text-sm font-semibold text-[var(--sb-warn)]">
            {notice}
          </p>
        ) : null}
      </Panel>
      <LiveRegion message={listening ? t("listening") : ""} />
    </div>
  );
}
