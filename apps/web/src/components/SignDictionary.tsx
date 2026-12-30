"use client";

import { useTranslations } from "next-intl";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import type { SignScript } from "@signbridge/sign-core";
import { readOwnSigns } from "@/lib/ownSigns";
import { loadDictionary, signerVideoUrl, type DictionarySign } from "@/lib/signData";
import { SignStage } from "./SignStage";
import { Chip, Icon, Panel, PillButton } from "./controls";

const CATEGORIES = [
  "everyday",
  "family",
  "health",
  "food",
  "places",
  "time",
  "school",
  "feelings",
  "animals",
  "colors",
  "numbers",
  "letters",
  "faith",
] as const;
const PAGE = 60;
const LOOK = { skin: "medium", highlightHands: false } as const;

const titleOf = (s: DictionarySign) =>
  s.category === "letters" && s.letter ? s.letter : (s.en[0] ?? s.ur[0] ?? s.letter ?? "");

export function SignDictionary() {
  const t = useTranslations("dictionary");
  const [signs, setSigns] = useState<DictionarySign[]>([]);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<DictionarySign | null>(null);
  const [playId, setPlayId] = useState(0);
  const [slow, setSlow] = useState(false);
  const [video, setVideo] = useState(false);

  useEffect(() => {
    loadDictionary()
      .then((recorded) => {
        const own = readOwnSigns("PSL").map((s): DictionarySign => ({
          clip_id: s.id,
          duration_ms: s.durationMs,
          category: "own",
          en: [s.word],
          ur: s.urdu ? [s.urdu] : [],
        }));
        setSigns([...own, ...recorded]);
      })
      .catch(() => setFailed(true));
  }, []);

  const q = useDeferredValue(query.trim().toLowerCase());
  const found = useMemo(() => {
    const starts: DictionarySign[] = [];
    const contains: DictionarySign[] = [];
    for (const s of signs) {
      if (category && s.category !== category) continue;
      const words = [...s.en, ...s.ur, ...(s.letter ? [s.letter.toLowerCase()] : [])];
      if (!q || words.some((w) => w.startsWith(q))) starts.push(s);
      else if (words.some((w) => w.includes(q))) contains.push(s);
    }
    return [...starts, ...contains];
  }, [signs, q, category]);

  const script = useMemo<SignScript | null>(
    () =>
      open && {
        version: "1.0",
        sign_language: "PSL",
        source: { lang: "en", text: titleOf(open) },
        segments: [
          {
            id: "dictionary",
            tokens: [
              {
                type: "sign",
                gloss: titleOf(open).toUpperCase() || open.clip_id,
                clip_id: open.clip_id,
                duration_ms: open.duration_ms,
                source_word: titleOf(open),
                confidence: 1,
              },
            ],
            nms: [],
            sentence_type: "statement",
          },
        ],
      },
    [open],
  );

  const show = (s: DictionarySign) => {
    setOpen(s);
    setVideo(false);
    setPlayId((n) => n + 1);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <Panel>
          <SignStage lang="PSL" script={script} playId={playId} speed={slow ? 0.5 : 1} look={LOOK}>
            {open ? (
              <div className="flex flex-col gap-3 pt-2">
                <div>
                  <h2 className="text-2xl font-extrabold" data-testid="open-sign">
                    {titleOf(open)}
                  </h2>
                  <p className="text-[var(--sb-muted)]">
                    <bdi>{open.en.slice(0, 5).join(", ")}</bdi>
                    {open.en.length && open.ur.length ? " · " : ""}
                    <bdi lang="ur">{open.ur.slice(0, 4).join("، ")}</bdi>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <PillButton onClick={() => setPlayId((n) => n + 1)}>
                    <Icon name="replay" /> {t("replay")}
                  </PillButton>
                  <PillButton
                    variant="secondary"
                    pressed={slow}
                    onClick={() => {
                      setSlow((v) => !v);
                      setPlayId((n) => n + 1);
                    }}
                  >
                    {t("slow")}
                  </PillButton>
                  {open.category !== "own" ? (
                    <PillButton
                      variant="secondary"
                      pressed={video}
                      onClick={() => setVideo((v) => !v)}
                    >
                      <Icon name="play" /> {t("signer")}
                    </PillButton>
                  ) : null}
                </div>
                {video ? (
                  <figure>
                    <video
                      key={open.clip_id}
                      src={signerVideoUrl(open)}
                      controls
                      autoPlay
                      muted
                      loop
                      playsInline
                      aria-label={t("signerVideo", { word: titleOf(open) })}
                      className="w-full rounded-2xl bg-black"
                    />
                    <figcaption className="mt-1 text-sm text-[var(--sb-muted)]">
                      {t("credit")}
                    </figcaption>
                  </figure>
                ) : null}
              </div>
            ) : (
              <p className="pt-2 text-[var(--sb-muted)]">{t("pick")}</p>
            )}
          </SignStage>
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="relative">
          <span className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-[var(--sb-muted)]">
            <Icon name="search" />
          </span>
          <input
            type="search"
            dir="auto"
            aria-label={t("search")}
            placeholder={t("search")}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(PAGE);
            }}
            className="min-h-14 w-full rounded-full border border-[var(--sb-control)] bg-[var(--sb-surface)] ps-12 pe-4 text-lg placeholder:text-[var(--sb-muted)]"
          />
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("categories")}>
          {[null, ...(signs.some((s) => s.category === "own") ? ["own"] : []), ...CATEGORIES].map(
            (c) => (
              <button
                key={c ?? "all"}
                type="button"
                aria-pressed={category === c}
                onClick={() => {
                  setCategory(c);
                  setLimit(PAGE);
                }}
                className={`min-h-11 rounded-full px-4 text-sm font-bold ${
                  category === c
                    ? "bg-[var(--sb-accent)] text-[var(--sb-on-accent)]"
                    : "bg-[var(--sb-surface-soft)] text-[var(--sb-fg)] hover:bg-[var(--sb-accent-soft)]"
                }`}
              >
                {t(`category.${c ?? "all"}`)}
              </button>
            ),
          )}
        </div>
        <p role="status" className="text-sm text-[var(--sb-muted)]">
          {failed ? t("failed") : t("count", { count: found.length })}
        </p>
        <ul className="flex flex-wrap gap-2" data-testid="sign-list">
          {found.slice(0, limit).map((s) => (
            <li key={s.clip_id}>
              <Chip active={open?.clip_id === s.clip_id} onClick={() => show(s)}>
                <bdi>{titleOf(s)}</bdi>
                {s.en[0] && s.ur[0] ? (
                  <bdi lang="ur" className="font-normal">
                    {s.ur[0]}
                  </bdi>
                ) : null}
              </Chip>
            </li>
          ))}
        </ul>
        {found.length > limit ? (
          <PillButton variant="secondary" onClick={() => setLimit((n) => n + PAGE * 2)}>
            {t("more")}
          </PillButton>
        ) : null}
        {signs.length > 0 && found.length === 0 ? <p>{t("none")}</p> : null}
      </div>
    </div>
  );
}
