"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { SignScript } from "@signbridge/sign-core";
import { retarget, type Motion } from "@signbridge/avatar";
import { describeSign, distance, LIMITS, type Descriptor } from "@signbridge/recognition";
import { useSignCamera } from "@/hooks/useSignCamera";
import {
  deleteOwnSign,
  exportOwnSigns,
  importOwnSigns,
  readOwnSigns,
  saveOwnSign,
  type OwnSign,
} from "@/lib/ownSigns";
import { loadLibrary, type SignLang } from "@/lib/signData";
import { CameraView } from "./CameraView";
import { SignStage } from "./SignStage";
import { SignLangChoice } from "./Translator";
import { Chip, Icon, Panel, PillButton } from "./controls";

/** Everyday words the recorded dictionary doesn't have. */
const WANTED = [
  ["hello", "سلام"],
  ["thank you", "شکریہ"],
  ["please", "برائے مہربانی"],
  ["yes", "ہاں"],
  ["water", "پانی"],
  ["eat", "کھانا"],
  ["drink", "پینا"],
  ["sleep", "سونا"],
  ["where", "کہاں"],
  ["stop", "رکو"],
  ["phone", "فون"],
  ["money", "پیسے"],
] as const;
const EXAMPLES = 3;
const PREVIEW = "own:preview";
const LOOK = { skin: "medium", highlightHands: false } as const;

interface Example {
  descriptor: Descriptor;
  motion: Motion;
}

export function TeachSign() {
  const t = useTranslations("teach");
  const [lang, setLang] = useState<SignLang>("PSL");
  const [word, setWord] = useState("");
  const [urdu, setUrdu] = useState("");
  const [examples, setExamples] = useState<Example[]>([]);
  const [saved, setSaved] = useState<OwnSign[]>([]);
  const [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState<{ id: string; word: string; durationMs: number } | null>(
    null,
  );
  const [playId, setPlayId] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setSaved(readOwnSigns(lang)), [lang]);

  const preview = async (motion: Motion) => {
    (await loadLibrary(lang)).add(PREVIEW, motion);
    setPlaying({
      id: PREVIEW,
      word: word.trim() || t("yourSign"),
      durationMs: Math.round(((motion.frames - 1) / motion.fps) * 1000),
    });
    setPlayId((n) => n + 1);
  };

  const camera = useSignCamera((segment, aspect) => {
    if (examples.length >= EXAMPLES) return;
    const descriptor = describeSign(segment.frames, aspect);
    const motion = retarget(segment.frames, { fps: segment.fps, aspect });
    if (!descriptor || !motion) return;
    const first = examples[0];
    if (first && distance(descriptor, first.descriptor) > LIMITS.maxDistance) {
      setNotice(t("different"));
      return;
    }
    setNotice("");
    setExamples((p) => [...p, { descriptor, motion }]);
    void preview(motion);
  });

  const script = useMemo<SignScript | null>(
    () =>
      playing && {
        version: "1.0",
        sign_language: lang,
        source: { lang: "en", text: playing.word },
        segments: [
          {
            id: "teach",
            tokens: [
              {
                type: "sign",
                gloss: playing.word.toUpperCase(),
                clip_id: playing.id,
                duration_ms: Math.max(1, playing.durationMs),
                source_word: playing.word,
                confidence: 1,
              },
            ],
            nms: [],
            sentence_type: "statement",
          },
        ],
      },
    [playing, lang],
  );

  const save = async () => {
    const middle = examples[Math.floor(examples.length / 2)];
    if (!middle || !word.trim()) return;
    const sign = saveOwnSign({
      lang,
      word,
      urdu,
      motion: middle.motion,
      descriptors: examples.map((e) => e.descriptor),
    });
    (await loadLibrary(lang)).add(sign.id, middle.motion);
    setSaved(readOwnSigns(lang));
    setExamples([]);
    setWord("");
    setUrdu("");
    setNotice(t("savedNote", { word: sign.word }));
  };

  const remove = async (s: OwnSign) => {
    deleteOwnSign(s.id);
    (await loadLibrary(lang)).remove(s.id);
    setSaved(readOwnSigns(lang));
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([exportOwnSigns()], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "signbridge-signs.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const count = importOwnSigns(await file.text());
      setSaved(readOwnSigns(lang));
      setNotice(t("imported", { count }));
    } catch {
      setNotice(t("importFailed"));
    }
  };

  const input =
    "min-h-12 w-full rounded-2xl border border-[var(--sb-control)] bg-[var(--sb-bg)] px-4 text-lg placeholder:text-[var(--sb-muted)]";

  return (
    <div className="flex flex-col gap-5">
      <SignLangChoice
        value={lang}
        onChange={(v) => {
          setLang(v);
          setExamples([]);
          setPlaying(null);
        }}
      />
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel>
          <h2 className="mb-3 text-xl font-bold">{t("stepWord")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="font-semibold">
              {t("word")}
              <input
                className={input}
                value={word}
                maxLength={60}
                dir="auto"
                onChange={(e) => setWord(e.target.value)}
              />
            </label>
            <label className="font-semibold">
              {t("urdu")}
              <input
                className={input}
                value={urdu}
                maxLength={60}
                dir="rtl"
                lang="ur"
                onChange={(e) => setUrdu(e.target.value)}
              />
            </label>
          </div>
          <p className="mb-2 mt-4 text-sm font-semibold text-[var(--sb-muted)]">{t("wanted")}</p>
          <div className="mb-6 flex flex-wrap gap-2">
            {WANTED.map(([en, ur]) => (
              <Chip
                key={en}
                active={word === en}
                onClick={() => {
                  setWord(en);
                  setUrdu(ur);
                }}
              >
                {en}
              </Chip>
            ))}
          </div>
          <h2 className="mb-3 text-xl font-bold">{t("stepRecord")}</h2>
          <CameraView camera={camera} />
        </Panel>

        <Panel>
          <h2 className="mb-3 text-xl font-bold">{t("stepCheck")}</h2>
          <SignStage lang={lang} script={script} playId={playId} look={LOOK}>
            <p role="status" data-testid="example-count" className="pt-2 text-lg font-semibold">
              {t("examples", { count: examples.length, total: EXAMPLES })}
            </p>
            {notice ? <p className="font-semibold text-[var(--sb-warn)]">{notice}</p> : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <PillButton disabled={!examples.length || !word.trim()} onClick={() => void save()}>
                {t("save")}
              </PillButton>
              <PillButton
                variant="secondary"
                disabled={!examples.length}
                onClick={() => {
                  setExamples([]);
                  setPlaying(null);
                }}
              >
                <Icon name="undo" /> {t("again")}
              </PillButton>
            </div>
          </SignStage>
        </Panel>
      </div>

      <Panel>
        <h2 className="mb-1 text-xl font-bold">{t("mine")}</h2>
        <p className="mb-4 text-[var(--sb-muted)]">{t("mineNote")}</p>
        {saved.length ? (
          <ul className="mb-4 flex flex-col gap-2">
            {saved.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--sb-surface-soft)] p-2 ps-4"
              >
                <span className="text-lg font-bold">
                  <bdi>{s.word}</bdi>{" "}
                  {s.urdu ? (
                    <bdi lang="ur" className="font-normal">
                      {s.urdu}
                    </bdi>
                  ) : null}
                </span>
                <span className="flex gap-2">
                  <PillButton
                    variant="secondary"
                    onClick={() => {
                      setPlaying({ id: s.id, word: s.word, durationMs: s.durationMs });
                      setPlayId((n) => n + 1);
                    }}
                  >
                    <Icon name="play" /> {t("play")}
                  </PillButton>
                  <PillButton variant="secondary" onClick={() => void remove(s)}>
                    <Icon name="trash" /> {t("delete")}
                  </PillButton>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4">{t("noneYet")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <PillButton variant="secondary" disabled={!saved.length} onClick={download}>
            {t("export")}
          </PillButton>
          <PillButton variant="secondary" onClick={() => fileRef.current?.click()}>
            {t("import")}
          </PillButton>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            aria-label={t("import")}
            className="hidden"
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      </Panel>
    </div>
  );
}
