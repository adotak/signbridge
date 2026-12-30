"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { BodyFrame } from "@signbridge/avatar";
import { LiveRegion, Select } from "@signbridge/ui";
import { useSignCamera } from "@/hooks/useSignCamera";
import {
  AGE_GROUPS,
  CONSENT_VERSION,
  deleteEverything,
  deleteTake,
  pack,
  readSession,
  readTakes,
  REGIONS,
  saveSession,
  saveTake,
  takeId,
  TAKES,
  WORDS,
  type Session,
  type Take,
} from "@/lib/recordings";
import { CameraView } from "./CameraView";
import { Chip, Icon, Panel, PillButton } from "./controls";

const COUNTDOWN = 3;
/** Longest take. Signs are shorter; this only stops a forgotten recording. */
const LIMIT_MS = 6000;
/** The take ends by itself once raised hands have been down for this long. */
const DOWN_MS = 500;

type Phase = { step: "idle" } | { step: "count"; left: number } | { step: "record" };

/** Hands lifted above the lower chest. */
function handsUp(f: BodyFrame): boolean {
  const [l, r] = [f.pose[11]!, f.pose[12]!];
  const width = Math.max(0.05, Math.abs(l[0] - r[0]));
  return [f.left, f.right].some((h) => h && (h.image[9]![1] - (l[1] + r[1]) / 2) / width < 1.45);
}

export function CollectSigns() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const t = useTranslations("collect");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    readSession()
      .then((s) => setSession(s ?? null))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p role="alert">{t("noStorage")}</p>;
  if (session === undefined) return <p>{t("loading")}</p>;
  if (session === null) {
    return (
      <ConsentStep
        onDone={(s) => {
          saveSession(s).then(
            () => setSession(s),
            () => setFailed(true),
          );
        }}
      />
    );
  }
  return <RecordStep session={session} onDeleted={() => setSession(null)} />;
}

function ConsentStep({ onDone }: { onDone: (s: Session) => void }) {
  const t = useTranslations("collect");
  const [code, setCode] = useState("P01");
  const [age, setAge] = useState<Session["participant"]["age_group"]>("18-29");
  const [region, setRegion] = useState<Session["participant"]["region"]>("kp");
  const [hand, setHand] = useState<"right" | "left">("right");
  const [ticks, setTicks] = useState({
    adult: false,
    positions: false,
    video: false,
    sharePositions: false,
    shareVideo: false,
  });
  const [error, setError] = useState("");

  const tick = (key: keyof typeof ticks, disabled = false) => (
    <label className={`flex items-start gap-3 py-2 ${disabled ? "text-[var(--sb-muted)]" : ""}`}>
      <input
        type="checkbox"
        checked={ticks[key]}
        disabled={disabled}
        onChange={(e) => {
          const on = e.target.checked;
          setTicks((p) => ({
            ...p,
            [key]: on,
            ...(key === "video" && !on ? { shareVideo: false } : {}),
          }));
        }}
        className="mt-0.5 h-6 w-6 shrink-0 accent-[var(--sb-accent)]"
      />
      <span className="text-lg">{t(`agree.${key}`)}</span>
    </label>
  );

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const clean = code.trim().toUpperCase();
        if (!/^[A-Z]{1,3}\d{1,4}$/.test(clean)) return setError(t("badCode"));
        if (!ticks.adult || !ticks.positions) return setError(t("needConsent"));
        onDone({
          format: "signbridge-recordings-1",
          sign_language: "PSL",
          participant: { code: clean, age_group: age, region, hand },
          consent: {
            form: CONSENT_VERSION,
            adult_and_explained: true,
            positions: true,
            video: ticks.video,
            share_positions: ticks.sharePositions,
            share_video: ticks.shareVideo,
          },
        });
      }}
      className="grid gap-5 lg:grid-cols-2"
    >
      <Panel>
        <h2 className="mb-3 text-xl font-bold">{t("aboutTitle")}</h2>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-lg">
          <li>{t("about.task", { words: WORDS.length, takes: TAKES })}</li>
          <li>{t("about.saved")}</li>
          <li>{t("about.device")}</li>
          <li>{t("about.use")}</li>
          <li>{t("about.rights")}</li>
        </ul>
        <p className="mt-4 text-[var(--sb-muted)]">{t("paperForm")}</p>
      </Panel>
      <Panel>
        <fieldset>
          <legend className="mb-2 text-xl font-bold">{t("agreeTitle")}</legend>
          {tick("adult")}
          {tick("positions")}
          {tick("video")}
          {tick("sharePositions")}
          {tick("shareVideo", !ticks.video)}
        </fieldset>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 font-semibold">
            {t("code")}
            <input
              value={code}
              maxLength={7}
              autoComplete="off"
              onChange={(e) => setCode(e.target.value)}
              className="min-h-11 rounded-lg border-2 border-[var(--sb-control)] bg-[var(--sb-surface)] px-3"
            />
          </label>
          <Select
            label={t("age")}
            value={age}
            onChange={setAge}
            options={AGE_GROUPS.map((a) => ({ value: a, label: a }))}
          />
          <Select
            label={t("region")}
            value={region}
            onChange={setRegion}
            options={REGIONS.map((r) => ({ value: r, label: t(`regions.${r}`) }))}
          />
          <Select
            label={t("hand")}
            value={hand}
            onChange={setHand}
            options={[
              { value: "right", label: t("right") },
              { value: "left", label: t("left") },
            ]}
          />
        </div>
        {error ? (
          <p role="alert" className="mt-4 font-semibold text-[var(--sb-warn)]">
            {error}
          </p>
        ) : null}
        <div className="mt-5">
          <PillButton type="submit">{t("begin")}</PillButton>
        </div>
      </Panel>
    </form>
  );
}

function RecordStep({ session, onDeleted }: { session: Session; onDeleted: () => void }) {
  const t = useTranslations("collect");
  const locale = useLocale();
  const { code } = session.participant;
  const [takes, setTakes] = useState<Take[]>([]);
  const [at, setAt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [notice, setNotice] = useState("");
  const [asking, setAsking] = useState(false);
  const [en, ur] = WORDS[at]!;
  const mine = takes.filter((x) => x.word === en);
  const done = new Set(
    WORDS.filter(([w]) => takes.filter((x) => x.word === w).length >= TAKES).map(([w]) => w),
  );

  const recording = useRef<{
    began: number;
    aspect: number;
    frames: Take["frames"];
    raised: boolean;
    downSince: number | null;
    recorder: MediaRecorder | null;
    chunks: Blob[];
  } | null>(null);

  useEffect(() => {
    readTakes()
      .then((all) => {
        setTakes(all);
        const next = WORDS.findIndex(([w]) => all.filter((x) => x.word === w).length < TAKES);
        setAt(Math.max(0, next));
      })
      .catch(() => setNotice(t("noStorage")));
  }, [t]);

  const camera = useSignCamera(
    () => undefined,
    (frame, now, aspect) => {
      const r = recording.current;
      if (!r) return;
      r.aspect = aspect;
      if (frame) r.frames.push({ t: now - r.began, frame });
      if (frame && handsUp(frame)) {
        r.raised = true;
        r.downSince = null;
      } else if (r.raised) {
        r.downSince ??= now;
      }
      const finished = r.downSince !== null && now - r.downSince > DOWN_MS;
      if (finished || now - r.began > LIMIT_MS) finish();
    },
  );
  const cameraOn = camera.status === "on";

  useEffect(() => {
    if (phase.step !== "count") return;
    const timer = setTimeout(() => {
      if (phase.left > 1) setPhase({ step: "count", left: phase.left - 1 });
      else begin();
    }, 800);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    if (cameraOn) return;
    recording.current?.recorder?.stop();
    recording.current = null;
    setPhase({ step: "idle" });
  }, [cameraOn]);

  function begin() {
    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    const stream = camera.videoRef.current?.srcObject as MediaStream | null;
    if (session.consent.video && stream && typeof MediaRecorder !== "undefined") {
      recorder = new MediaRecorder(stream, { videoBitsPerSecond: 2_500_000 });
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start();
    }
    recording.current = {
      began: performance.now(),
      aspect: 4 / 3,
      frames: [],
      raised: false,
      downSince: null,
      recorder,
      chunks,
    };
    setNotice("");
    setPhase({ step: "record" });
  }

  function finish() {
    const r = recording.current;
    recording.current = null;
    setPhase({ step: "idle" });
    if (!r) return;
    const store = async (video?: Blob) => {
      if (!r.raised || r.frames.filter((f) => f.frame.left || f.frame.right).length < 6) {
        setNotice(t("noHands"));
        return;
      }
      const used = new Set(mine.map((x) => x.id));
      let n = 1;
      while (used.has(takeId(code, en, n))) n++;
      const take: Take = {
        id: takeId(code, en, n),
        word: en,
        ur,
        aspect: r.aspect,
        frames: r.frames,
        video,
      };
      try {
        await saveTake(take);
      } catch {
        setNotice(t("noStorage"));
        return;
      }
      setTakes((p) => [...p, take]);
      // Keep the signer moving: next word after the last take, otherwise count down again.
      if (mine.length + 1 >= TAKES) setAt((i) => Math.min(WORDS.length - 1, i + 1));
      else setPhase({ step: "count", left: COUNTDOWN });
    };
    if (r.recorder && r.recorder.state !== "inactive") {
      r.recorder.onstop = () => void store(new Blob(r.chunks, { type: r.recorder!.mimeType }));
      r.recorder.stop();
    } else void store();
  }

  const undo = async () => {
    const last = mine[mine.length - 1];
    if (!last) return;
    await deleteTake(last.id);
    setTakes((p) => p.filter((x) => x.id !== last.id));
  };

  const download = async () => {
    const url = URL.createObjectURL(await pack(session, takes));
    const a = document.createElement("a");
    a.href = url;
    a.download = `signbridge-${code}.zip`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel>
        <div className="mb-4 text-center">
          <p className="text-sm font-semibold text-[var(--sb-muted)]">
            {t("wordOf", { at: at + 1, total: WORDS.length })}
          </p>
          <h2 className="text-4xl font-extrabold" data-testid="collect-word">
            <bdi lang="en">{en}</bdi> · <bdi lang="ur">{ur}</bdi>
          </h2>
          <p role="status" className="text-lg font-semibold" data-testid="collect-count">
            {t("takes", { count: mine.length, total: TAKES })}
          </p>
        </div>
        <div className="relative">
          <CameraView camera={camera} />
          {phase.step === "count" ? (
            <p className="pointer-events-none absolute inset-0 grid place-items-center text-9xl font-black text-white [text-shadow:0_2px_16px_#000]">
              {phase.left}
            </p>
          ) : null}
          {phase.step === "record" ? (
            <p className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded-full bg-red-700 px-5 py-2 text-xl font-bold text-white">
              ● {t("recording")}
            </p>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {phase.step === "idle" ? (
            <PillButton
              disabled={!cameraOn}
              onClick={() => setPhase({ step: "count", left: COUNTDOWN })}
            >
              <Icon name="camera" /> {t("record")}
            </PillButton>
          ) : (
            <PillButton
              variant="danger"
              onClick={() => {
                if (phase.step === "record") finish();
                setPhase({ step: "idle" });
              }}
            >
              {phase.step === "record" ? t("stop") : t("pause")}
            </PillButton>
          )}
          <PillButton
            variant="secondary"
            disabled={!mine.length || phase.step !== "idle"}
            onClick={() => void undo()}
          >
            <Icon name="undo" /> {t("redo")}
          </PillButton>
          <PillButton
            variant="secondary"
            disabled={at >= WORDS.length - 1 || phase.step !== "idle"}
            onClick={() => setAt((i) => i + 1)}
          >
            {t("skip")}
          </PillButton>
        </div>
        {notice ? (
          <p role="alert" className="mt-3 font-semibold text-[var(--sb-warn)]">
            {notice}
          </p>
        ) : null}
        <p className="mt-4 text-sm text-[var(--sb-muted)]">{t("tip")}</p>
      </Panel>

      <Panel>
        <h2 className="mb-1 text-xl font-bold">{t("words")}</h2>
        <p className="mb-3 text-[var(--sb-muted)]">
          {t("progress", { done: done.size, total: WORDS.length, takes: takes.length })}
        </p>
        <div className="flex flex-wrap gap-2">
          {WORDS.map(([w, u], i) => (
            <Chip
              key={w}
              active={i === at}
              onClick={() => {
                if (phase.step === "idle") setAt(i);
              }}
            >
              <bdi>
                {done.has(w) ? "✓ " : ""}
                {locale === "en" ? w : u}
              </bdi>
              {done.has(w) ? <span className="sr-only"> {t("done")}</span> : null}
            </Chip>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          <PillButton disabled={!takes.length} onClick={() => void download()}>
            {t("download")}
          </PillButton>
          <PillButton variant="secondary" onClick={() => setAsking(true)}>
            <Icon name="trash" /> {t("finish")}
          </PillButton>
        </div>
        {asking ? (
          <div role="alert" className="mt-4 rounded-2xl bg-[var(--sb-warn-bg)] p-4">
            <p className="mb-3 font-semibold">{t("finishAsk", { count: takes.length, code })}</p>
            <div className="flex flex-wrap gap-2">
              <PillButton
                variant="danger"
                onClick={() =>
                  void deleteEverything().then(onDeleted, () => setNotice(t("noStorage")))
                }
              >
                {t("finishYes")}
              </PillButton>
              <PillButton variant="secondary" onClick={() => setAsking(false)}>
                {t("finishNo")}
              </PillButton>
            </div>
          </div>
        ) : null}
        <p className="mt-4 text-sm text-[var(--sb-muted)]">{t("storedHere")}</p>
      </Panel>
      <LiveRegion
        message={
          phase.step === "count"
            ? String(phase.left)
            : phase.step === "record"
              ? t("recording")
              : ""
        }
      />
    </div>
  );
}
