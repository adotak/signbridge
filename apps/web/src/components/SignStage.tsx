"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildTimeline, entryAt, type SignScript, type Token } from "@signbridge/sign-core";
import type { AvatarRenderer } from "@signbridge/avatar";
import { modelUrl, SKINS, useAvatarLook } from "@/lib/avatarLook";
import { loadLibrary, type SignLang } from "@/lib/signData";

/** The word a token stands for, as the reader wrote it. */
export function tokenText(t: Token): string {
  if (t.type === "sign") {
    const word = t.source_word || t.gloss.replaceAll("-", " ").toLowerCase();
    return word === "i" ? "I" : word;
  }
  return t.type === "fingerspell" ? t.source_word || t.text : t.value;
}

/** True when the avatar spells this word because there is no recorded sign for it. */
export const isSpelled = (t: Token) =>
  t.type === "fingerspell" || (t.type === "sign" && !t.clip_id);

/** The avatar. Plays `script` from the start whenever `playId` changes. */
export function SignStage({
  lang,
  script,
  playId,
  speed = 1,
  onToken,
  children,
}: {
  lang: SignLang;
  script: SignScript | null;
  playId: number;
  speed?: number;
  /** Index of the token being signed, counted over the whole script; null when finished. */
  onToken?: (index: number | null) => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("stage");
  const look = useAvatarLook();
  const person = look?.person;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<AvatarRenderer | null>(null);
  /** The person the renderer was last asked to show. */
  const shownRef = useRef(person);
  const personRef = useRef(person);
  useEffect(() => {
    personRef.current = person;
  }, [person]);
  const [running, setRunning] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "noData" | "no3d">("loading");
  const [current, setCurrent] = useState<Token | null>(null);
  const onTokenRef = useRef(onToken);
  useEffect(() => {
    onTokenRef.current = onToken;
  });

  const ready = person !== undefined;
  useEffect(() => {
    if (!ready) return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let disposed = false;
    let ro: ResizeObserver | undefined;
    try {
      if (!(canvas.getContext("webgl2") || canvas.getContext("webgl"))) throw new Error("webgl");
    } catch {
      setState("no3d");
      return;
    }
    void import("@signbridge/avatar").then(({ createAvatarRenderer }) => {
      if (disposed) return;
      const r = createAvatarRenderer(canvas, {
        pose: "neutral",
        background: "#dcebe4",
        modelUrl: modelUrl(personRef.current ?? "simple"),
        onReady: () => setState((s) => (s === "loading" ? "ready" : s)),
      });
      rendererRef.current = r;
      shownRef.current = personRef.current;
      const resize = () => r.resize(wrap.clientWidth, wrap.clientHeight);
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(wrap);
      setRunning(true);
    });
    return () => {
      disposed = true;
      ro?.disconnect();
      rendererRef.current?.dispose();
      rendererRef.current = null;
      setRunning(false);
    };
  }, [ready]);

  useEffect(() => {
    if (!running || !person || shownRef.current === person) return;
    shownRef.current = person;
    void rendererRef.current?.setModel(modelUrl(person));
  }, [person, running]);

  useEffect(() => {
    if (!look) return;
    rendererRef.current?.setAppearance({
      skinTone: SKINS[look.skin],
      highlightHands: look.highlightHands,
    });
  }, [look, running]);

  const timeline = useMemo(
    () => (script ? buildTimeline(script, { speed, startAt: 0, fitToSource: false }) : null),
    [script, speed],
  );

  useEffect(() => {
    if (!timeline || !script || timeline.entries.length === 0) return;
    let raf = 0;
    let stopped = false;
    let last = -2;
    const run = () => {
      const began = performance.now();
      const step = () => {
        if (stopped) return;
        const time = (performance.now() - began) / 1000;
        const entry = rendererRef.current
          ? rendererRef.current.syncTime(timeline, time).entry
          : entryAt(timeline, time);
        const index = entry ? timeline.entries.indexOf(entry) : -1;
        if (index !== last) {
          last = index;
          setCurrent(entry?.token ?? null);
          onTokenRef.current?.(entry ? index : null);
        }
        // Keep going briefly afterwards so the arms come to rest.
        if (time < timeline.duration + 1) raf = requestAnimationFrame(step);
      };
      rendererRef.current?.loadScripts([script]);
      raf = requestAnimationFrame(step);
    };
    loadLibrary(lang)
      .then((library) => {
        rendererRef.current?.setLibrary(library);
        setState((s) => (s === "noData" ? "ready" : s));
      })
      .catch(() => setState((s) => (s === "no3d" ? s : "noData")))
      .finally(() => {
        if (!stopped) run();
      });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
    // Changing the speed alone must not restart signing halfway; the next play uses it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [script, playId, lang]);

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={wrapRef}
        className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl bg-[#dcebe4]"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={current ? t("signing", { word: tokenText(current) }) : t("resting")}
          data-testid="sign-stage"
          className="block h-full w-full"
        />
        {state === "loading" ? (
          <p className="absolute inset-0 grid place-items-center font-semibold text-[#105649]">
            {t("loading")}
          </p>
        ) : null}
        {current ? (
          <p
            data-testid="current-word"
            className="absolute inset-x-0 bottom-3 mx-auto w-fit max-w-[90%] rounded-full bg-black/80 px-4 py-1 text-center text-lg font-bold text-white"
          >
            {tokenText(current)}
            {isSpelled(current) ? (
              <span className="ms-2 text-sm font-medium text-yellow-200">{t("spelled")}</span>
            ) : null}
          </p>
        ) : null}
      </div>
      {state === "noData" || state === "no3d" ? (
        <p role="alert" className="text-sm font-semibold text-[var(--sb-warn)]">
          {t(state)}
        </p>
      ) : null}
      {children}
    </div>
  );
}
