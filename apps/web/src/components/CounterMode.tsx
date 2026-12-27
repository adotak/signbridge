"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { buildTimeline, type SignScript, type Token } from "@signbridge/sign-core";
import type { AvatarRenderer } from "@signbridge/avatar";
import { Button, LiveRegion, Select, Slider, Toggle } from "@signbridge/ui";
import { tryCreateMediaPipeHandSession, type LandmarkFrame } from "@/lib/landmarks";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const DEMO_SIGNS = ["HELLO", "HELP", "MEDICINE", "PAIN", "DOCTOR", "THANK-YOU"] as const;

type SignLang = "PSL" | "ASL";
type OutputLang = "en" | "ur";

function tokenLabel(tok: Token): string {
  if (tok.type === "sign") return tok.gloss;
  return tok.type === "fingerspell" ? `FS:${tok.text}` : `#${tok.value}`;
}

interface TopKItem {
  gloss: string;
  confidence: number;
}

export function CounterMode() {
  const t = useTranslations("counter");

  // Signer -> Text -> Speech state
  const [signLang, setSignLang] = useState<SignLang>("PSL");
  const [outputLang, setOutputLang] = useState<OutputLang>("en");
  const [cameraConsent, setCameraConsent] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [mpReady, setMpReady] = useState(false);
  const [historyGlosses, setHistoryGlosses] = useState<string[]>([]);
  const [predictedGloss, setPredictedGloss] = useState<string | null>(null);
  const [topK, setTopK] = useState<TopKItem[]>([]);
  const [unsure, setUnsure] = useState(false);
  const [sentenceText, setSentenceText] = useState("");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [speakAuto, setSpeakAuto] = useState(true);
  const [ttsRate, setTtsRate] = useState(1.0);
  const [ttsPitch, setTtsPitch] = useState(1.0);

  // Correction UI (consent-gated)
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionConsent, setCorrectionConsent] = useState(false);
  const [correctionText, setCorrectionText] = useState("");
  const [correctionStatus, setCorrectionStatus] = useState<string | null>(null);

  // Hearing -> Sign Avatar state
  const [hearingInput, setHearingInput] = useState("");
  const [hearingCaption, setHearingCaption] = useState("");
  const [avatarGloss, setAvatarGloss] = useState("—");
  const [statusMsg, setStatusMsg] = useState("");

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopDetectionRef = useRef<(() => void) | null>(null);
  /** Last sign accepted from the camera; cleared when the hand leaves the frame. */
  const heldGlossRef = useRef<string | null>(null);
  const recognizingRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<AvatarRenderer | null>(null);
  const signingRaf = useRef(0);

  // Mount Three.js avatar for the hearing -> sign side
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    try {
      const ctx = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (!ctx) return;
    } catch {
      return;
    }
    let disposed = false;
    let ro: ResizeObserver | undefined;
    void import("@signbridge/avatar").then(({ createAvatarRenderer }) => {
      if (disposed || !canvasRef.current || !wrapRef.current) return;
      const r = createAvatarRenderer(canvasRef.current, { pose: "neutral", background: "#f4f1e8" });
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

  const speakText = async (text: string) => {
    if (!text.trim()) return;
    try {
      await fetch(`${API_URL}/v1/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, rate: ttsRate }),
      });
    } catch {
      // Fall through to browser Web Speech API
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = ttsRate;
      u.pitch = ttsPitch;
      u.lang = outputLang === "ur" ? "ur-PK" : "en-US";
      window.speechSynthesis.speak(u);
    }
  };

  const recognizeFrames = async (frames: LandmarkFrame[], fromCamera = false) => {
    try {
      const res = await fetch(`${API_URL}/v1/sign-recognition/frames`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sign_language: signLang,
          target_lang: outputLang,
          frames,
          history_glosses: historyGlosses,
          top_k: 5,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        predicted_gloss: string;
        accepted: boolean;
        top_k: TopKItem[];
        sentence_text: string;
        latency_ms: number;
      };
      if (fromCamera && !streamRef.current) return; // camera stopped while waiting
      setPredictedGloss(data.predicted_gloss);
      setTopK(data.top_k);
      setLatencyMs(data.latency_ms);
      setUnsure(!data.accepted);
      if (!data.accepted) {
        setStatusMsg(t("lowConfidence"));
        return;
      }
      if (fromCamera) {
        if (heldGlossRef.current === data.predicted_gloss) return; // same sign still held
        heldGlossRef.current = data.predicted_gloss;
      }
      setHistoryGlosses((prev) => [...prev.slice(-7), data.predicted_gloss]);
      setSentenceText(data.sentence_text);
      setStatusMsg(t("recognizedAnnouncement", { gloss: data.predicted_gloss }));
      if (speakAuto) void speakText(data.sentence_text);
    } catch {
      setStatusMsg(t("apiOffline"));
    }
  };

  // The camera loop outlives a render, so it must call the newest closure, not the first one.
  const recognizeRef = useRef(recognizeFrames);
  useEffect(() => {
    recognizeRef.current = recognizeFrames;
  });

  const simulateSign = async (gloss: string) => {
    try {
      const res = await fetch(
        `${API_URL}/v1/sign-recognition/sample-frame?gloss=${encodeURIComponent(gloss)}&sign_language=${signLang}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const sample = (await res.json()) as { frames: LandmarkFrame[] };
      await recognizeFrames(sample.frames);
    } catch {
      // Deterministic offline fallback so counter UI remains verifiable without API
      setPredictedGloss(gloss);
      setUnsure(false);
      setTopK([]); // no model ran, so there is no confidence to show
      setStatusMsg(t("apiOffline"));
      const nextHist = [...historyGlosses.slice(-7), gloss];
      setHistoryGlosses(nextHist);
      const sent = nextHist.map((g) => g.toLowerCase().replace("-", " ")).join(" ") + ".";
      setSentenceText(sent.charAt(0).toUpperCase() + sent.slice(1));
      setLatencyMs(null);
      if (speakAuto) void speakText(sent);
    }
  };

  const stopCamera = () => {
    stopDetectionRef.current?.();
    stopDetectionRef.current = null;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    heldGlossRef.current = null;
  };

  const toggleCamera = async () => {
    if (cameraActive) {
      stopCamera();
      setCameraActive(false);
      return;
    }
    if (!cameraConsent) {
      setStatusMsg(t("cameraConsentRequired"));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      const session = await tryCreateMediaPipeHandSession();
      if (streamRef.current !== stream) {
        session?.close(); // camera was stopped while the model was loading
        return;
      }
      setMpReady(Boolean(session));
      if (session && videoRef.current) {
        const videoEl = videoRef.current;
        const interval = setInterval(() => {
          if (recognizingRef.current) return; // one request at a time
          const frame = session.detectFromVideo(videoEl, performance.now());
          if (!frame || frame.length === 0) {
            heldGlossRef.current = null;
            return;
          }
          recognizingRef.current = true;
          void recognizeRef.current([frame], true).finally(() => {
            recognizingRef.current = false;
          });
        }, 500);
        stopDetectionRef.current = () => {
          clearInterval(interval);
          session.close();
        };
      }
    } catch {
      stopCamera(); // never leave the camera on after a failed start
      setCameraActive(false);
      setStatusMsg(t("cameraUnavailable"));
    }
  };

  useEffect(() => {
    return () => {
      stopCamera();
      cancelAnimationFrame(signingRaf.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only touches refs
  }, []);

  const submitCorrection = async (chosen: string) => {
    setCorrectionStatus(null);
    try {
      const auth = await fetch(`${API_URL}/v1/auth/guest`, { method: "POST" });
      if (!auth.ok) throw new Error("auth");
      const { access_token } = (await auth.json()) as { access_token: string };
      const res = await fetch(`${API_URL}/v1/sign-recognition/corrections`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${access_token}`,
        },
        body: JSON.stringify({
          predicted_gloss: predictedGloss ?? "UNKNOWN",
          top_k: topK,
          sentence_text: sentenceText,
          confidence: topK[0]?.confidence ?? 0,
          user_correction: chosen,
          correction_consented: correctionConsent,
        }),
      });
      if (res.status === 403) {
        setCorrectionStatus(t("correctionDenied"));
        return;
      }
      if (!res.ok) throw new Error("err");
      setCorrectionStatus(t("correctionSaved"));
      setCorrectionText("");
    } catch {
      setCorrectionStatus(t("apiOffline"));
    }
  };

  const sendHearingSpeech = async () => {
    const clean = hearingInput.trim();
    if (!clean) return;
    setHearingCaption(clean);
    setHearingInput("");
    try {
      const res = await fetch(`${API_URL}/v1/translate/text-to-sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean, sign_language: signLang }),
      });
      if (!res.ok) throw new Error("err");
      const script = (await res.json()) as SignScript;
      const now = performance.now() / 1000;
      const timed: SignScript = {
        ...script,
        source: { ...script.source, t_start: now, t_end: now + 3 },
      };
      const tl = buildTimeline(timed, { startAt: now });
      rendererRef.current?.loadScripts([timed]);
      cancelAnimationFrame(signingRaf.current);
      const end = tl.entries[tl.entries.length - 1]?.tEnd ?? now;
      const play = () => {
        const time = performance.now() / 1000;
        const entry =
          rendererRef.current?.syncTime(tl, time).entry ??
          tl.entries.find((e) => time >= e.tStart && time < e.tEnd);
        if (entry) setAvatarGloss(tokenLabel(entry.token));
        if (time <= end + 0.2) signingRaf.current = requestAnimationFrame(play);
      };
      const firstTok = tl.entries[0]?.token;
      setAvatarGloss(firstTok ? tokenLabel(firstTok) : "—");
      signingRaf.current = requestAnimationFrame(play);
    } catch {
      setAvatarGloss(clean.toUpperCase());
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-4 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4">
        <Select<SignLang>
          label={t("signLanguage")}
          value={signLang}
          onChange={setSignLang}
          options={[
            { value: "PSL", label: "PSL (Pakistan Sign Language)" },
            { value: "ASL", label: "ASL (American Sign Language)" },
          ]}
        />
        <Select<OutputLang>
          label={t("outputLanguage")}
          value={outputLang}
          onChange={setOutputLang}
          options={[
            { value: "en", label: "English" },
            { value: "ur", label: "اردو (Urdu)" },
          ]}
        />
      </div>

      {/* Split-screen Counter Mode */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* LEFT: Signer -> Text -> Speech */}
        <section
          aria-labelledby="signer-side-title"
          className="flex flex-col gap-4 rounded-xl border-4 border-[var(--sb-accent)] bg-[var(--sb-surface)] p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="signer-side-title" className="text-2xl font-bold">
              {t("signerPaneTitle")}
            </h2>
            {cameraActive ? (
              <span className="rounded bg-red-700 px-2 py-1 text-xs font-bold text-white">
                {mpReady ? t("landmarksLive") : t("cameraLive")}
              </span>
            ) : null}
          </div>

          <Toggle
            label={t("cameraConsentLabel")}
            description={t("cameraConsentDesc")}
            checked={cameraConsent}
            onChange={setCameraConsent}
          />

          <div className="relative aspect-video overflow-hidden rounded-lg border-2 border-[var(--sb-fg)] bg-black text-white">
            <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
            {!cameraActive ? (
              <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm">
                {t("cameraPlaceholder")}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void toggleCamera()} pressed={cameraActive}>
              {cameraActive ? t("stopCamera") : t("startCamera")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setHistoryGlosses([]);
                setPredictedGloss(null);
                setTopK([]);
                setUnsure(false);
                setSentenceText("");
              }}
            >
              {t("clearSentence")}
            </Button>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">{t("simulateSignsLabel")}</p>
            <div className="flex flex-wrap gap-2">
              {DEMO_SIGNS.map((g) => (
                <Button key={g} variant="secondary" onClick={() => void simulateSign(g)}>
                  {g}
                </Button>
              ))}
            </div>
          </div>

          <div
            data-testid="recognized-output"
            className="rounded-xl border-2 border-[var(--sb-fg)] bg-black p-4 text-yellow-200"
          >
            <p className="text-sm">
              {t("glossLabel")}: <strong>{historyGlosses.join(" ") || "—"}</strong>
              {latencyMs !== null ? ` · ${latencyMs} ms` : ""}
            </p>
            <p className="mt-2 text-2xl font-bold" data-testid="recognized-sentence">
              {sentenceText || t("waitingForSigns")}
            </p>
            {unsure ? (
              <p className="mt-2 text-sm font-semibold" data-testid="low-confidence">
                {t("lowConfidence")}
              </p>
            ) : null}
            {topK.length > 0 ? (
              <p className="mt-1 text-xs opacity-80">
                Top-k:{" "}
                {topK.map((p) => `${p.gloss} (${Math.round(p.confidence * 100)}%)`).join(" · ")}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Toggle label={t("speakAuto")} checked={speakAuto} onChange={setSpeakAuto} />
            <Button variant="secondary" onClick={() => void speakText(sentenceText)}>
              {t("speakNow")}
            </Button>
            <Button
              variant="secondary"
              pressed={correctionOpen}
              onClick={() => setCorrectionOpen((o) => !o)}
            >
              {t("thatsWrong")}
            </Button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Slider
              label={t("ttsRate")}
              value={ttsRate}
              min={0.5}
              max={1.5}
              step={0.1}
              onChange={setTtsRate}
              format={(v) => `${v.toFixed(1)}×`}
            />
            <Slider
              label={t("ttsPitch")}
              value={ttsPitch}
              min={0.5}
              max={1.5}
              step={0.1}
              onChange={setTtsPitch}
              format={(v) => `${v.toFixed(1)}`}
            />
          </div>

          {correctionOpen ? (
            <div
              data-testid="correction-panel"
              className="flex flex-col gap-3 rounded-lg border-2 border-[var(--sb-warn)] bg-[var(--sb-warn-bg)] p-3"
            >
              <Toggle
                label={t("correctionConsentLabel")}
                checked={correctionConsent}
                onChange={setCorrectionConsent}
              />
              <div className="flex flex-wrap gap-2">
                {topK.slice(1, 5).map((alt) => (
                  <Button
                    key={alt.gloss}
                    variant="secondary"
                    onClick={() => void submitCorrection(alt.gloss)}
                  >
                    {alt.gloss}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={correctionText}
                  onChange={(e) => setCorrectionText(e.target.value)}
                  placeholder={t("correctionPlaceholder")}
                  aria-label={t("correctionPlaceholder")}
                  className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
                />
                <Button onClick={() => void submitCorrection(correctionText || "UNKNOWN")}>
                  {t("submitCorrection")}
                </Button>
              </div>
              {correctionStatus ? <p role="status">{correctionStatus}</p> : null}
            </div>
          ) : null}
        </section>

        {/* RIGHT: Hearing -> Captions + Sign Avatar */}
        <section
          aria-labelledby="hearing-side-title"
          className="flex flex-col gap-4 rounded-xl border-4 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-5"
        >
          <h2 id="hearing-side-title" className="text-2xl font-bold">
            {t("hearingPaneTitle")}
          </h2>

          <div
            ref={wrapRef}
            className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border-2 border-[var(--sb-fg)]"
          >
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t("hearingAvatarAria", { lang: signLang, gloss: avatarGloss })}
              className="block h-full w-full"
            />
            <div className="absolute bottom-2 start-2 rounded bg-black/80 px-2 py-1 text-sm font-bold text-yellow-300">
              {signLang}: {avatarGloss}
            </div>
          </div>

          <div className="min-h-20 rounded-xl border-2 border-[var(--sb-fg)] bg-black p-4 text-2xl font-bold text-white">
            {hearingCaption || t("hearingCaptionPlaceholder")}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendHearingSpeech();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={hearingInput}
              onChange={(e) => setHearingInput(e.target.value)}
              placeholder={t("hearingInputPlaceholder")}
              aria-label={t("hearingInputPlaceholder")}
              className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
            />
            <Button type="submit">{t("sendToSigner")}</Button>
          </form>
        </section>
      </div>

      <LiveRegion message={statusMsg} />
    </div>
  );
}
