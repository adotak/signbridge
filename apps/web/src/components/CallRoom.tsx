"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildTimeline,
  catchUp,
  type SignScript,
  type Timeline,
  type Token,
} from "@signbridge/sign-core";
import type { AvatarRenderer } from "@signbridge/avatar";
import { Button, LiveRegion, Select, Slider, Toggle } from "@signbridge/ui";
import { modelUrl, SKINS, useAvatarLook } from "@/lib/avatarLook";
import { loadLibrary } from "@/lib/signData";
import { speak } from "@/lib/speech";
import { SignToText } from "./SignToText";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

// Close codes sent by the call room WebSocket.
const WS_POLICY_VIOLATION = 1008; // token missing, invalid or expired
const WS_REPLACED = 4001; // the same participant connected again elsewhere

type Role = "deaf_signer" | "hard_of_hearing" | "hearing";
type SignLang = "PSL" | "ASL";
type ConnState = "idle" | "connecting" | "connected" | "reconnecting" | "disconnected";

interface Participant {
  participant_id: string;
  display_name: string;
  role: Role;
  color: string;
  consent_granted: boolean;
  sign_language: SignLang;
}

interface SpeechTurn {
  speaker_id: string;
  speaker_name: string;
  speaker_color: string;
  text: string;
  final: boolean;
  t_sent_ms: number;
  scripts_by_lang?: Record<string, SignScript>;
}

interface SignerUtterance {
  speaker_id: string;
  speaker_name: string;
  speaker_color: string;
  gloss: string;
  text: string;
  speak_tts: boolean;
}

export function CallRoom() {
  const t = useTranslations("call");
  const locale = useLocale();

  // Join / setup state
  const [roomId, setRoomId] = useState("");
  const [displayName, setDisplayName] = useState("Ayesha");
  const [role, setRole] = useState<Role>("deaf_signer");
  const [signLang, setSignLang] = useState<SignLang>("PSL");
  const [consentGranted, setConsentGranted] = useState(false);

  // Active call state
  const [connState, setConnState] = useState<ConnState>("idle");
  const [myId, setMyId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [activeTurn, setActiveTurn] = useState<SpeechTurn | null>(null);
  const [transcriptLog, setTranscriptLog] = useState<
    { id: string; speaker: string; color: string; text: string; latencyMs?: number }[]
  >([]);
  const [utteranceText, setUtteranceText] = useState("");
  const [deafReplyText, setDeafReplyText] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [micListening, setMicListening] = useState(false);
  const [audioVolume, setAudioVolume] = useState(70);
  const [speed, setSpeed] = useState(1.0);
  const [summarizedNotice, setSummarizedNotice] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Avatar & live timeline
  const look = useAvatarLook();
  const person = look?.person;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<AvatarRenderer | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  const intentionalLeave = useRef(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const speechRecRef = useRef<any>(null);

  const [liveTimeline, setLiveTimeline] = useState<Timeline>({
    signLanguage: signLang,
    entries: [],
    duration: 0,
  });
  const [liveScripts, setLiveScripts] = useState<SignScript[]>([]);
  const [activeGloss, setActiveGloss] = useState<string>("—");

  // Read optional ?room= from URL on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("room");
      if (q) setRoomId(q);
    }
  }, []);

  const inCall = connState !== "idle";
  // Mount avatar renderer when in call
  useEffect(() => {
    if (!inCall) return;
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
      const r = createAvatarRenderer(canvasRef.current, {
        pose: "neutral",
        background: "#f4f1e8",
        modelUrl: modelUrl(person ?? "simple"),
      });
      if (look) {
        r.setAppearance({ skinTone: SKINS[look.skin], highlightHands: look.highlightHands });
      }
      rendererRef.current = r;
      loadLibrary(signLang)
        .then((library) => !disposed && r.setLibrary(library))
        .catch(() => undefined); // without recordings the avatar stays at rest; captions still work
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
    // The avatar is set up once per call; choices made elsewhere apply to the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inCall]);

  // Animate avatar along the live timeline using performance.now()/1000
  useEffect(() => {
    if (liveTimeline.entries.length === 0) return;
    let raf = 0;
    const tick = () => {
      const now = performance.now() / 1000;
      const r = rendererRef.current;
      if (r) {
        r.loadScripts(liveScripts);
        const st = r.syncTime(liveTimeline, now);
        if (st.entry) {
          const tok = st.entry.token;
          setActiveGloss(
            tok.type === "sign"
              ? tok.gloss
              : tok.type === "fingerspell"
                ? `FS:${tok.text}`
                : `#${tok.value}`,
          );
        }
      } else {
        const match = liveTimeline.entries.find((e) => now >= e.tStart && now < e.tEnd);
        if (match) {
          const tok = match.token;
          setActiveGloss(
            tok.type === "sign"
              ? tok.gloss
              : tok.type === "fingerspell"
                ? `FS:${tok.text}`
                : `#${tok.value}`,
          );
        }
      }
      if (now <= (liveTimeline.entries[liveTimeline.entries.length - 1]?.tEnd ?? 0) + 0.2) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [liveTimeline, liveScripts]);

  const handleIncomingTurn = useCallback(
    (turn: SpeechTurn) => {
      setActiveTurn(turn);
      const latencyMs = Math.max(0, Date.now() - turn.t_sent_ms);
      if (turn.final) {
        setTranscriptLog((prev) => [
          ...prev.slice(-29),
          {
            id: `${turn.t_sent_ms}-${Math.random()}`,
            speaker: turn.speaker_name,
            color: turn.speaker_color,
            text: turn.text,
            latencyMs,
          },
        ]);
      }
      const script = turn.scripts_by_lang?.[signLang] ?? turn.scripts_by_lang?.PSL;
      if (script && script.segments.length > 0) {
        const allTokens: Token[] = script.segments.flatMap((s) => s.tokens);
        const { queue, decision } = catchUp(allTokens, allTokens.length * 0.65, speed, 2.5);
        setSummarizedNotice(decision.summarized);
        const now = performance.now() / 1000;
        const clampedScript: SignScript = {
          ...script,
          source: { ...script.source, t_start: now, t_end: now + 2.4 },
          segments: [{ ...script.segments[0]!, tokens: queue }],
        };
        setLiveScripts([clampedScript]);
        setLiveTimeline(buildTimeline(clampedScript, { speed: decision.speed, startAt: now }));
      }
    },
    [signLang, speed],
  );

  // The socket outlives a render, so it must call the newest handler (current speed and language).
  const incomingTurnRef = useRef(handleIncomingTurn);
  useEffect(() => {
    incomingTurnRef.current = handleIncomingTurn;
  }, [handleIncomingTurn]);

  /** The API issues a call token only with explicit consent; it carries our name and role. */
  const requestCallToken = useCallback(
    async (targetRoom: string) => {
      const res = await fetch(`${API_URL}/v1/calls/rooms/${encodeURIComponent(targetRoom)}/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName.trim() || "Participant",
          role,
          consent_granted: true,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return ((await res.json()) as { ws_token: string }).ws_token;
    },
    [displayName, role],
  );

  const connectWs = useCallback(
    (targetRoom: string, token: string, isReconnect = false) => {
      intentionalLeave.current = false;
      setErrorMsg(null);
      setConnState(isReconnect ? "reconnecting" : "connecting");

      const wsBase = API_URL.replace(/^http/, "ws");
      const params = new URLSearchParams({ token, sign_lang: signLang });

      const ws = new WebSocket(`${wsBase}/v1/calls/${encodeURIComponent(targetRoom)}/ws?${params}`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnState("connected");
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === "room_joined") {
            retryCount.current = 0; // only once the server has accepted our token
            setMyId(String(msg.participant_id));
            setParticipants((msg.participants as Participant[]) ?? []);
            setAnnouncement(t("joinedAnnouncement"));
          } else if (msg.type === "participants") {
            setParticipants((msg.participants as Participant[]) ?? []);
          } else if (msg.type === "sign_turn") {
            incomingTurnRef.current(msg as unknown as SpeechTurn);
          } else if (msg.type === "signer_utterance") {
            const u = msg as unknown as SignerUtterance;
            setTranscriptLog((prev) => [
              ...prev.slice(-29),
              {
                id: `sig-${Date.now()}-${Math.random()}`,
                speaker: `${u.speaker_name} (Sign)`,
                color: u.speaker_color,
                text: u.text,
              },
            ]);
            if (u.speak_tts && role === "hearing") {
              speak(u.text, /[\u0600-\u06ff]/.test(u.text) ? "ur" : "en");
            }
          } else if (msg.type === "error") {
            setErrorMsg(String(msg.detail ?? "Call error"));
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      const scheduleReconnect = (needsNewToken: boolean) => {
        setConnState("reconnecting");
        const delay = Math.min(8000, 800 * Math.pow(2, retryCount.current));
        retryCount.current += 1;
        reconnectTimer.current = setTimeout(() => {
          if (!needsNewToken) {
            connectWs(targetRoom, token, true);
            return;
          }
          requestCallToken(targetRoom)
            .then((fresh) => {
              if (!intentionalLeave.current) connectWs(targetRoom, fresh, true);
            })
            .catch(() => {
              if (!intentionalLeave.current) scheduleReconnect(true);
            });
        }, delay);
      };

      ws.onclose = (ev?: CloseEvent) => {
        if (intentionalLeave.current) {
          setConnState("idle");
          return;
        }
        if (wsRef.current !== ws) return; // an older socket we already replaced
        if (ev?.code === WS_REPLACED) {
          wsRef.current = null;
          setConnState("idle");
          setErrorMsg(t("joinedElsewhere"));
          return;
        }
        scheduleReconnect(ev?.code === WS_POLICY_VIOLATION);
      };
    },
    [signLang, role, requestCallToken, t],
  );

  useEffect(() => {
    return () => {
      intentionalLeave.current = true;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      speechRecRef.current?.abort();
      wsRef.current?.close();
    };
  }, []);

  const createAndJoin = async () => {
    if (!consentGranted) {
      setErrorMsg(t("consentRequired"));
      return;
    }
    setErrorMsg(null);
    let targetRoom = roomId.trim();
    if (!targetRoom) {
      try {
        const res = await fetch(`${API_URL}/v1/calls/rooms`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "SignBridge Live Call", sign_language: signLang }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const room = (await res.json()) as { room_id: string };
        targetRoom = room.room_id;
        setRoomId(targetRoom);
      } catch {
        setErrorMsg(t("apiUnreachable"));
        return;
      }
    }
    try {
      connectWs(targetRoom, await requestCallToken(targetRoom));
    } catch {
      setErrorMsg(t("apiUnreachable"));
    }
  };

  const stopMic = () => {
    speechRecRef.current?.abort();
    speechRecRef.current = null;
    setMicListening(false);
  };

  const leaveCall = () => {
    intentionalLeave.current = true;
    stopMic();
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    wsRef.current?.close();
    wsRef.current = null;
    setConnState("idle");
    setParticipants([]);
    setActiveTurn(null);
  };

  const sendSpeechText = (text: string, isFinal = true) => {
    const clean = text.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "speech_caption",
        text: clean,
        lang: locale,
        final: isFinal,
        t_sent_ms: Date.now(),
      }),
    );
    if (isFinal) setUtteranceText("");
  };

  const sendSigned = (text: string, gloss: string) => {
    const clean = text.trim();
    if (!clean || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: "sign_message",
        text: clean,
        gloss,
        speak_tts: true,
      }),
    );
  };

  const sendDeafReply = () => {
    sendSigned(deafReplyText, deafReplyText.trim().toUpperCase());
    setDeafReplyText("");
  };

  const toggleMicSpeech = () => {
    if (micListening) {
      stopMic();
      return;
    }
    const SpeechRec =
      typeof window !== "undefined"
        ? (window as unknown as Record<string, unknown>).SpeechRecognition ||
          (window as unknown as Record<string, unknown>).webkitSpeechRecognition
        : null;
    if (!SpeechRec) {
      setErrorMsg(t("speechRecUnsupported"));
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rec = new (SpeechRec as any)();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = locale === "ur" ? "ur-PK" : locale === "ps" ? "ps-AF" : "en-US";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (ev: any) => {
      if (speechRecRef.current !== rec) return; // stopped while a result was on its way
      const last = ev.results[ev.results.length - 1];
      if (!last) return;
      const transcript = String(last[0]?.transcript ?? "");
      sendSpeechText(transcript, Boolean(last.isFinal));
    };
    rec.onend = () => {
      if (speechRecRef.current !== rec) return;
      speechRecRef.current = null;
      setMicListening(false);
    };
    speechRecRef.current = rec;
    rec.start();
    setMicListening(true);
  };

  const toggleMidCallConsent = (next: boolean) => {
    setConsentGranted(next);
    if (!next) stopMic();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "set_consent", granted: next }));
    }
  };

  const activeSpeakerId = useMemo(
    () => activeTurn?.speaker_id ?? participants[0]?.participant_id ?? null,
    [activeTurn, participants],
  );

  if (connState === "idle") {
    return (
      <section
        aria-labelledby="join-heading"
        className="flex max-w-2xl flex-col gap-5 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-6"
      >
        <h2 id="join-heading" className="text-2xl font-bold">
          {t("joinTitle")}
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1 font-semibold">
            <span>{t("displayName")}</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="min-h-11 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
            />
          </label>
          <label className="flex flex-col gap-1 font-semibold">
            <span>{t("roomCode")}</span>
            <input
              type="text"
              value={roomId}
              placeholder={t("roomCodePlaceholder")}
              onChange={(e) => setRoomId(e.target.value)}
              className="min-h-11 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
            />
          </label>
          <Select<Role>
            label={t("roleLabel")}
            value={role}
            onChange={setRole}
            options={[
              { value: "deaf_signer", label: t("roles.deaf_signer") },
              { value: "hard_of_hearing", label: t("roles.hard_of_hearing") },
              { value: "hearing", label: t("roles.hearing") },
            ]}
          />
          <Select<SignLang>
            label={t("signLanguage")}
            value={signLang}
            onChange={setSignLang}
            options={[
              { value: "PSL", label: "PSL (Pakistan Sign Language)" },
              { value: "ASL", label: "ASL (American Sign Language)" },
            ]}
          />
        </div>

        <Toggle
          label={t("consentLabel")}
          description={t("consentDesc")}
          checked={consentGranted}
          onChange={setConsentGranted}
        />

        {errorMsg ? (
          <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-red-900">
            {errorMsg}
          </p>
        ) : null}

        <div>
          <Button onClick={() => void createAndJoin()}>{t("joinButton")}</Button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Persistent Machine Translation & Connection Indicator (Section 7.6 / 15) */}
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-warn-bg)] px-4 py-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="rounded bg-[var(--sb-accent)] px-2 py-1 text-sm font-bold text-[var(--sb-on-accent)]">
            {t("roomLabel")}: {roomId}
          </span>
          <span className="font-semibold" data-testid="mt-indicator">
            {t("machineTranslationActive")}
          </span>
          <span className="text-sm">({t(`conn.${connState}`)})</span>
        </div>
        <div className="flex items-center gap-3">
          <Toggle
            label={t("midCallConsent")}
            checked={consentGranted}
            onChange={toggleMidCallConsent}
          />
          <Button variant="secondary" onClick={leaveCall}>
            {t("leaveButton")}
          </Button>
        </div>
      </div>

      {errorMsg ? (
        <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-red-900">
          {errorMsg}
        </p>
      ) : null}

      {/* Participant tiles + Avatar adjacent to the active speaker tile */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {participants.map((p) => {
          const isSpeaker = p.participant_id === activeSpeakerId;
          return (
            <div
              key={p.participant_id}
              data-testid={`tile-${p.participant_id}`}
              className="flex flex-col gap-3 rounded-xl border-4 bg-[var(--sb-surface)] p-4"
              style={{ borderColor: p.color }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-lg font-bold">
                  {p.display_name} {p.participant_id === myId ? `(${t("you")})` : ""}
                </span>
                <span
                  className="rounded px-2 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: p.color }}
                >
                  {t(`roles.${p.role}`)}
                </span>
              </div>
              <p className="text-sm text-[var(--sb-muted)]">
                {p.consent_granted ? t("consentActive") : t("consentOptedOut")}
              </p>
              {isSpeaker && activeTurn ? (
                <div
                  className="rounded-lg bg-black p-3 text-yellow-200"
                  data-testid="speaker-caption"
                >
                  <p className="text-lg font-semibold">{activeTurn.text}</p>
                </div>
              ) : null}
            </div>
          );
        })}

        {/* Signing Avatar Tile adjacent to the speaker */}
        <div
          className="flex flex-col gap-2 rounded-xl border-4 border-[var(--sb-accent)] bg-[var(--sb-surface)] p-3"
          data-testid="call-avatar-tile"
        >
          <div className="flex items-center justify-between">
            <span className="font-bold">{t("avatarTileTitle", { lang: signLang })}</span>
            {summarizedNotice ? (
              <span className="rounded bg-amber-200 px-2 py-0.5 text-xs font-bold text-black">
                {t("summarizedBadge")}
              </span>
            ) : null}
          </div>
          <div
            ref={wrapRef}
            className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border-2 border-[var(--sb-fg)]"
          >
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={t("avatarAria", { lang: signLang, gloss: activeGloss })}
              className="block h-full w-full"
            />
            <div className="absolute bottom-2 start-2 rounded bg-black/80 px-2 py-1 text-sm font-bold text-yellow-300">
              {signLang}: {activeGloss}
            </div>
          </div>
          <Slider
            label={t("signingSpeed")}
            value={speed}
            min={0.5}
            max={1.5}
            step={0.1}
            onChange={setSpeed}
            format={(v) => `${v.toFixed(1)}×`}
          />
          {role === "hard_of_hearing" ? (
            <Slider
              label={t("originalAudioVol")}
              value={audioVolume}
              min={0}
              max={100}
              step={5}
              onChange={setAudioVolume}
              format={(v) => `${v}%`}
            />
          ) : null}
        </div>
      </div>

      {/* Live Speech & Deaf-Reply Controls */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendSpeechText(utteranceText, true);
          }}
          className="flex flex-col gap-3 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
        >
          <h3 className="text-lg font-bold">{t("speechInputTitle")}</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={utteranceText}
              onChange={(e) => setUtteranceText(e.target.value)}
              placeholder={t("speechInputPlaceholder")}
              aria-label={t("speechInputTitle")}
              className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
            />
            <Button type="submit">{t("sendSpeech")}</Button>
          </div>
          <div>
            <Button variant="secondary" pressed={micListening} onClick={toggleMicSpeech}>
              {micListening ? t("stopMic") : t("startMic")}
            </Button>
          </div>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendDeafReply();
          }}
          className="flex flex-col gap-3 rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
        >
          <h3 className="text-lg font-bold">{t("deafReplyTitle")}</h3>
          <div className="flex gap-2">
            <input
              type="text"
              value={deafReplyText}
              onChange={(e) => setDeafReplyText(e.target.value)}
              placeholder={t("deafReplyPlaceholder")}
              aria-label={t("deafReplyTitle")}
              className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] px-3"
            />
            <Button type="submit">{t("sendDeafReply")}</Button>
          </div>
          <div>
            <Button
              variant="secondary"
              pressed={cameraOpen}
              onClick={() => setCameraOpen((v) => !v)}
            >
              {cameraOpen ? t("closeCamera") : t("openCamera")}
            </Button>
          </div>
        </form>
      </div>

      {cameraOpen ? (
        <section aria-label={t("openCamera")} data-testid="call-camera">
          <SignToText lang={signLang} compact onSend={sendSigned} />
        </section>
      ) : null}

      {/* Transcript History */}
      <section
        aria-labelledby="log-heading"
        className="rounded-xl border-2 border-[var(--sb-fg)] bg-[var(--sb-surface)] p-4"
      >
        <h3 id="log-heading" className="mb-2 text-lg font-bold">
          {t("transcriptTitle")}
        </h3>
        {transcriptLog.length === 0 ? (
          <p className="text-sm text-[var(--sb-muted)]">{t("noTurnsYet")}</p>
        ) : (
          <ul className="space-y-2">
            {transcriptLog.map((item) => (
              <li key={item.id} className="flex flex-wrap items-baseline gap-2">
                <span
                  className="rounded px-2 py-0.5 text-xs font-bold text-white"
                  style={{ backgroundColor: item.color }}
                >
                  {item.speaker}
                </span>
                <span>{item.text}</span>
                {item.latencyMs !== undefined ? (
                  <span className="text-xs text-[var(--sb-muted)]">({item.latencyMs} ms)</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <LiveRegion message={announcement} />
    </div>
  );
}
