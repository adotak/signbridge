"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildTimeline,
  mergeTimelines,
  type SignScript,
  type Timeline,
  type TimelineEntry,
} from "@signbridge/sign-core";
import type { AvatarRenderer } from "@signbridge/avatar";
import { SKIN_TONES } from "@signbridge/avatar";
import { Button, LiveRegion, Select, Slider, Toggle } from "@signbridge/ui";
import {
  parseVttClient,
  SAMPLE_DURATION_S,
  SAMPLE_LESSON_VTT,
  type ParsedCue,
} from "@/lib/sampleLesson";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type SignLang = "PSL" | "ASL";
type ContrastMode = "high" | "standard" | "inverted";
type AvatarPos = "right" | "left";
type AvatarSize = "sm" | "md" | "lg";

const CONTRAST_STYLES: Record<ContrastMode, string> = {
  high: "bg-black text-yellow-200 border-yellow-300",
  standard: "bg-[var(--sb-surface)] text-[var(--sb-fg)] border-[var(--sb-fg)]",
  inverted: "bg-white text-black border-black",
};

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: "max-w-xs",
  md: "max-w-md",
  lg: "max-w-xl",
};

/** Offline fallback so the player still demonstrates fingerspelling + sync if the API is offline. */
function fallbackScriptForCue(cue: ParsedCue, signLanguage: SignLang): SignScript {
  const words = cue.text.match(/[A-Za-z0-9]+/g) ?? [];
  const drop = new Set(["a", "an", "the", "is", "are", "am", "to", "of", "do"]);
  const tokens = words
    .filter((w) => !drop.has(w.toLowerCase()))
    .map((w) =>
      /^[0-9]+$/.test(w)
        ? ({ type: "number", value: w, confidence: 1 } as const)
        : w.length > 7
          ? ({ type: "fingerspell", text: w.toUpperCase(), confidence: 1 } as const)
          : ({ type: "sign", gloss: w.toUpperCase(), sign_id: null, confidence: 0.7 } as const),
    );
  const isQ = cue.text.trim().endsWith("?");
  return {
    version: "1.0",
    sign_language: signLanguage,
    source: { lang: "en", text: cue.text, t_start: cue.t_start, t_end: cue.t_end },
    segments: [
      {
        id: `offline_${Math.round(cue.t_start * 100)}`,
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
        speaker_id: cue.speaker ?? null,
      },
    ],
  };
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VideoSignPlayer() {
  const t = useTranslations("watch");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<AvatarRenderer | null>(null);
  /** Captions being shown: the sample lesson until the user uploads their own. */
  const captionsRef = useRef(SAMPLE_LESSON_VTT);
  const videoUrlRef = useRef<string | null>(null);
  const latestRequest = useRef(0);

  const [signLang, setSignLang] = useState<SignLang>("PSL");
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [cues, setCues] = useState<ParsedCue[]>([]);
  const [scripts, setScripts] = useState<SignScript[]>([]);
  const [apiNotice, setApiNotice] = useState<string | null>(null);

  // Playback state (synced to <video> when uploaded, or built-in 2-min clock for sample lesson).
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(SAMPLE_DURATION_S);
  const [speed, setSpeed] = useState(1.0);

  // Accessibility & avatar controls (Section 4.1 C2, C7, Section 13)
  const [captionSize, setCaptionSize] = useState(24);
  const [contrast, setContrast] = useState<ContrastMode>("high");
  const [avatarPos, setAvatarPos] = useState<AvatarPos>("right");
  const [avatarSize, setAvatarSize] = useState<AvatarSize>("md");
  const [highlightHands, setHighlightHands] = useState(false);
  const [skin, setSkin] = useState<keyof typeof SKIN_TONES>("medium");
  const [activeEntry, setActiveEntry] = useState<TimelineEntry | undefined>(undefined);
  const [announcement, setAnnouncement] = useState("");

  // Deaf-reviewer feedback form state (Section 8.6)
  const [reviewOpen, setReviewOpen] = useState(false);
  const [understandable, setUnderstandable] = useState(4);
  const [natural, setNatural] = useState(3);
  const [errorTag, setErrorTag] = useState<
    "handshape" | "location" | "movement" | "nms" | "timing" | "wrong_gloss" | "other"
  >("wrong_gloss");
  const [comment, setComment] = useState("");
  const [reviewStatus, setReviewStatus] = useState<string | null>(null);

  // Build merged timeline whenever scripts or user speed changes.
  const timeline: Timeline = useMemo(
    () => mergeTimelines(scripts.map((s) => buildTimeline(s, { speed }))),
    [scripts, speed],
  );

  const activeCue = useMemo(
    () => cues.find((c) => currentTime >= c.t_start && currentTime <= c.t_end),
    [cues, currentTime],
  );

  // Translate a VTT/SRT string via API (with honest offline fallback).
  const processCaptions = async (vttText: string, lang: SignLang) => {
    const request = ++latestRequest.current;
    captionsRef.current = vttText;
    const applyDuration = (loaded: ParsedCue[]) => {
      if (videoUrlRef.current || !loaded.length) return; // the video sets its own length
      const end = loaded[loaded.length - 1]!.t_end;
      setDuration(vttText === SAMPLE_LESSON_VTT ? Math.max(SAMPLE_DURATION_S, end) : end);
    };
    setApiNotice(null);
    try {
      const res = await fetch(`${API_URL}/v1/media/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sign_language: lang, captions_text: vttText }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const job = (await res.json()) as {
        cues: ParsedCue[];
        sign_scripts: SignScript[];
        notice?: string | null;
      };
      if (request !== latestRequest.current) return; // a newer choice replaced this one
      setCues(job.cues);
      setScripts(job.sign_scripts);
      applyDuration(job.cues);
      if (job.notice) setApiNotice(job.notice);
      setAnnouncement(t("loadedCount", { count: job.cues.length, lang }));
    } catch {
      if (request !== latestRequest.current) return;
      const parsed = parseVttClient(vttText);
      setCues(parsed);
      applyDuration(parsed);
      setScripts(parsed.map((c) => fallbackScriptForCue(c, lang)));
      setApiNotice(t("offlineFallback"));
      setAnnouncement(t("loadedCount", { count: parsed.length, lang }));
    }
  };

  // Load the sample lesson on mount, and re-translate the current captions on a language change.
  useEffect(() => {
    void processCaptions(captionsRef.current, signLang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signLang]);

  // Mount Three.js avatar renderer.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let disposed = false;
    let ro: ResizeObserver | undefined;
    try {
      const testCtx = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!testCtx) return;
    } catch {
      return;
    }
    void import("@signbridge/avatar").then(({ createAvatarRenderer }) => {
      if (disposed || !canvasRef.current || !wrapRef.current) return;
      const r = createAvatarRenderer(canvasRef.current, {
        pose: "neutral",
        background: "#f4f1e8",
      });
      rendererRef.current = r;
      const resize = () => r.resize(wrap.clientWidth, wrap.clientHeight);
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(wrap);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.loadScripts(scripts);
  }, [scripts]);

  useEffect(() => {
    rendererRef.current?.setAppearance({ skinTone: SKIN_TONES[skin], highlightHands });
  }, [skin, highlightHands]);

  // Advance clock when playing without an uploaded <video>.
  useEffect(() => {
    if (!playing || videoUrl) return;
    let last = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= duration) {
          setPlaying(false);
          return duration;
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, videoUrl, speed, duration]);

  // Sync <video> playbackRate.
  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed]);

  // Sync avatar rig to currentTime.
  useEffect(() => {
    const r = rendererRef.current;
    if (!r) {
      // Even without WebGL (e.g. jsdom), keep the gloss badge synced.
      const match = timeline.entries.find((e) => currentTime >= e.tStart && currentTime < e.tEnd);
      setActiveEntry(match);
      return;
    }
    const state = r.syncTime(timeline, currentTime);
    setActiveEntry(state.entry);
  }, [timeline, currentTime]);

  useEffect(() => {
    return () => {
      if (videoUrlRef.current) URL.revokeObjectURL(videoUrlRef.current);
    };
  }, []);

  const togglePlay = () => {
    const v = videoRef.current;
    if (v && videoUrl) {
      if (v.paused) void v.play();
      else v.pause();
    } else {
      if (!playing && currentTime >= duration) setCurrentTime(0); // play again from the start
      setPlaying((p) => !p);
    }
  };

  const seekTo = (sec: number) => {
    const clamped = Math.max(0, Math.min(duration, sec));
    setCurrentTime(clamped);
    if (videoRef.current && videoUrl) videoRef.current.currentTime = clamped;
  };

  const replayLast5s = () => {
    setSpeed(0.7);
    seekTo(currentTime - 5);
    if (videoRef.current && videoUrl) void videoRef.current.play();
    else setPlaying(true);
    setAnnouncement(t("replayingSlow"));
  };

  const handleVideoUpload = (file: File | undefined) => {
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrlRef.current = URL.createObjectURL(file);
    setVideoUrl(videoUrlRef.current);
    setCurrentTime(0);
    setPlaying(false);
  };

  const handleCaptionUpload = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    await processCaptions(text, signLang);
  };

  const submitReview = async () => {
    setReviewStatus(null);
    const targetId =
      activeEntry?.clipId ?? `${signLang.toLowerCase()}:t=${Math.round(currentTime)}`;
    try {
      const authRes = await fetch(`${API_URL}/v1/auth/guest`, { method: "POST" });
      if (!authRes.ok) throw new Error("auth failed");
      const { access_token } = (await authRes.json()) as { access_token: string };
      const res = await fetch(`${API_URL}/v1/reviews`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${access_token}`,
        },
        body: JSON.stringify({
          target_type: "translation",
          target_id: targetId,
          rating_understandable: understandable,
          rating_natural: natural,
          error_tag: errorTag,
          comment: comment || null,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setReviewStatus(t("reviewSaved"));
      setComment("");
      setAnnouncement(t("reviewSaved"));
    } catch {
      setReviewStatus(t("reviewError"));
    }
  };

  const tokenLabel = activeEntry
    ? activeEntry.token.type === "sign"
      ? activeEntry.token.gloss
      : activeEntry.token.type === "fingerspell"
        ? `FS: ${activeEntry.token.text}`
        : `#${activeEntry.token.value}`
    : "—";

  const avatarPanel = (
    <div className={`flex w-full flex-col gap-2 ${SIZE_CLASSES[avatarSize]}`}>
      <div
        ref={wrapRef}
        className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-[var(--sb-fg)]"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={t("avatarLabel", { lang: signLang, gloss: tokenLabel })}
          className="block h-full w-full"
        />
        <div
          className="absolute bottom-2 start-2 rounded bg-black/80 px-2 py-1 text-sm font-bold text-white"
          data-testid="active-gloss"
        >
          {signLang}: {tokenLabel}
          {activeEntry ? ` (${Math.round(activeEntry.token.confidence * 100)}%)` : ""}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={replayLast5s}>
          {t("replay5s")}
        </Button>
        <Button variant="secondary" pressed={reviewOpen} onClick={() => setReviewOpen((o) => !o)}>
          {t("reportWrongSign")}
        </Button>
      </div>
    </div>
  );

  const videoPanel = (
    <div className="flex flex-1 flex-col gap-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border-2 border-[var(--sb-fg)] bg-black text-white">
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || SAMPLE_DURATION_S)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            className="h-full w-full"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-lg font-bold">{t("sampleVideoTitle")}</p>
            <p className="text-sm opacity-80">{t("sampleVideoHint")}</p>
            <p className="font-mono text-2xl">
              {formatTime(currentTime)} / {formatTime(duration)}
            </p>
          </div>
        )}
      </div>

      {/* Synced caption bar (never overlaps avatar, max 3 lines, >=4.5:1 contrast) */}
      <div
        role="region"
        aria-label={t("captionsRegion")}
        aria-live="polite"
        data-testid="caption-bar"
        className={`min-h-20 rounded-xl border-2 p-4 ${CONTRAST_STYLES[contrast]}`}
        style={{ fontSize: `${captionSize}px`, lineHeight: 1.4 }}
      >
        {activeCue ? (
          <p className="line-clamp-3">
            {activeCue.speaker ? (
              <span className="me-2 rounded bg-[var(--sb-accent)] px-2 py-0.5 text-sm font-bold text-[var(--sb-on-accent)]">
                {activeCue.speaker}
              </span>
            ) : null}
            {activeCue.text}
          </p>
        ) : (
          <p className="opacity-70">{t("noCaptionAtTime")}</p>
        )}
      </div>

      {/* Transport controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-3">
        <Button onClick={togglePlay} pressed={playing}>
          {playing ? t("pause") : t("play")}
        </Button>
        <div className="flex-1 min-w-40">
          <Slider
            label={t("seek")}
            value={currentTime}
            min={0}
            max={duration}
            step={0.5}
            onChange={seekTo}
            format={(v) => `${formatTime(v)} / ${formatTime(duration)}`}
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Source bar */}
      <section
        aria-label={t("sourceControls")}
        className="flex flex-wrap items-end gap-4 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
      >
        <Select<SignLang>
          label={t("signLanguage")}
          value={signLang}
          onChange={setSignLang}
          options={[
            { value: "PSL", label: "PSL (Pakistan Sign Language)" },
            { value: "ASL", label: "ASL (American Sign Language)" },
          ]}
        />
        <label className="flex flex-col gap-1 font-semibold">
          <span>{t("uploadVideo")}</span>
          <input
            type="file"
            accept="video/*"
            onChange={(e) => handleVideoUpload(e.target.files?.[0])}
            className="min-h-11 rounded border-2 border-[var(--sb-fg)] p-2 text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          <span>{t("uploadCaptions")}</span>
          <input
            type="file"
            accept=".vtt,.srt,text/vtt"
            onChange={(e) => void handleCaptionUpload(e.target.files?.[0])}
            className="min-h-11 rounded border-2 border-[var(--sb-fg)] p-2 text-sm"
          />
        </label>
      </section>

      {apiNotice ? (
        <p
          role="status"
          className="rounded-lg border-2 border-dashed border-[var(--sb-muted)] p-3 text-sm"
        >
          {apiNotice}
        </p>
      ) : null}

      {/* Main stage: video + captions beside avatar (order controlled by avatarPos) */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {avatarPos === "left" ? avatarPanel : null}
        {videoPanel}
        {avatarPos === "right" ? avatarPanel : null}
      </div>

      {/* Deaf-reviewer feedback form (Section 8.6) */}
      {reviewOpen ? (
        <section
          aria-labelledby="review-heading"
          className="flex flex-col gap-4 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
        >
          <h2 id="review-heading" className="text-xl font-bold">
            {t("reviewTitle")}
          </h2>
          <p className="text-sm text-[var(--sb-muted)]">
            {t("reviewTarget")}:{" "}
            <code>{activeEntry?.clipId ?? `${signLang}:t=${Math.round(currentTime)}`}</code>
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            <Slider
              label={t("ratingUnderstandable")}
              value={understandable}
              min={1}
              max={5}
              step={1}
              onChange={setUnderstandable}
              format={(v) => `${v}/5`}
            />
            <Slider
              label={t("ratingNatural")}
              value={natural}
              min={1}
              max={5}
              step={1}
              onChange={setNatural}
              format={(v) => `${v}/5`}
            />
            <Select
              label={t("errorTag")}
              value={errorTag}
              onChange={setErrorTag}
              options={[
                { value: "wrong_gloss", label: t("errors.wrong_gloss") },
                { value: "handshape", label: t("errors.handshape") },
                { value: "location", label: t("errors.location") },
                { value: "movement", label: t("errors.movement") },
                { value: "nms", label: t("errors.nms") },
                { value: "timing", label: t("errors.timing") },
                { value: "other", label: t("errors.other") },
              ]}
            />
          </div>
          <label className="flex flex-col gap-1 font-semibold">
            <span>{t("reviewComment")}</span>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={2}
              className="rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-2"
            />
          </label>
          <div className="flex items-center gap-3">
            <Button onClick={() => void submitReview()}>{t("submitReview")}</Button>
            {reviewStatus ? <span role="status">{reviewStatus}</span> : null}
          </div>
        </section>
      ) : null}

      {/* Display & avatar settings */}
      <section
        aria-labelledby="watch-settings-heading"
        className="grid gap-4 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4 md:grid-cols-3"
      >
        <h2 id="watch-settings-heading" className="text-xl font-bold md:col-span-3">
          {t("settingsTitle")}
        </h2>
        <Slider
          label={t("signingSpeed")}
          value={speed}
          min={0.5}
          max={1.5}
          step={0.1}
          onChange={setSpeed}
          format={(v) => `${v.toFixed(1)}×`}
        />
        <Slider
          label={t("captionSize")}
          value={captionSize}
          min={18}
          max={42}
          step={2}
          onChange={setCaptionSize}
          format={(v) => `${v}px`}
        />
        <Select<ContrastMode>
          label={t("captionContrast")}
          value={contrast}
          onChange={setContrast}
          options={[
            { value: "high", label: t("contrasts.high") },
            { value: "standard", label: t("contrasts.standard") },
            { value: "inverted", label: t("contrasts.inverted") },
          ]}
        />
        <Select<AvatarPos>
          label={t("avatarPosition")}
          value={avatarPos}
          onChange={setAvatarPos}
          options={[
            { value: "right", label: t("positions.right") },
            { value: "left", label: t("positions.left") },
          ]}
        />
        <Select<AvatarSize>
          label={t("avatarSize")}
          value={avatarSize}
          onChange={setAvatarSize}
          options={[
            { value: "sm", label: t("sizes.sm") },
            { value: "md", label: t("sizes.md") },
            { value: "lg", label: t("sizes.lg") },
          ]}
        />
        <Select<keyof typeof SKIN_TONES>
          label={t("skinTone")}
          value={skin}
          onChange={setSkin}
          options={(Object.keys(SKIN_TONES) as (keyof typeof SKIN_TONES)[]).map((k) => ({
            value: k,
            label: k,
          }))}
        />
        <Toggle label={t("highlightHands")} checked={highlightHands} onChange={setHighlightHands} />
      </section>

      <LiveRegion message={announcement} />
    </div>
  );
}
