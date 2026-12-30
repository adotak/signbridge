"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BodyFrame } from "@signbridge/avatar";
import { SignSegmenter, type SignSegment } from "@signbridge/recognition";
import type { SignTracker } from "@/lib/signCamera";

export type CameraStatus = "off" | "starting" | "on" | "blocked" | "failed";
/** What the signer should know right now. */
export type SigningState = "nobody" | "ready" | "signing";

/** Runs the camera and reports each finished sign. Everything stays on the device. */
export function useSignCamera(
  onSign: (segment: SignSegment, aspect: number) => void,
  /** Also hand over every tracked frame; null while nobody is in view. */
  onFrame?: (frame: BodyFrame | null, now: number, aspect: number) => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<CameraStatus>("off");
  const [signing, setSigning] = useState<SigningState>("nobody");
  const session = useRef<{ stop: () => void } | null>(null);
  const onSignRef = useRef(onSign);
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    onFrameRef.current = onFrame;
    onSignRef.current = onSign;
  });

  const stop = useCallback(() => {
    session.current?.stop();
    session.current = null;
    setStatus("off");
    setSigning("nobody");
  }, []);

  const start = useCallback(async () => {
    session.current?.stop();
    let stopped = false;
    let raf = 0;
    let stream: MediaStream | undefined;
    let tracker: SignTracker | undefined;
    const mine = {
      stop: () => {
        stopped = true;
        cancelAnimationFrame(raf);
        stream?.getTracks().forEach((tr) => tr.stop());
        tracker?.close();
        tracker = undefined;
      },
    };
    session.current = mine;
    setStatus("starting");
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      const video = videoRef.current;
      if (stopped || !video) return mine.stop();
      video.srcObject = stream;
      await video.play();
      const { createSignTracker } = await import("@/lib/signCamera");
      const created = await createSignTracker();
      if (stopped) return created.close();
      tracker = created;
      setStatus("on");

      const aspect = video.videoWidth / video.videoHeight;
      const segmenter = new SignSegmenter(aspect);
      let lastTime = -1;
      const loop = () => {
        if (stopped) return;
        raf = requestAnimationFrame(loop);
        if (video.currentTime === lastTime) return; // no new camera image yet
        lastTime = video.currentTime;
        const now = performance.now();
        const frame = tracker?.track(video, now) ?? null;
        draw(overlayRef.current, video, frame);
        onFrameRef.current?.(frame, now, aspect);
        if (!frame) {
          segmenter.reset();
          setSigning("nobody");
          return;
        }
        const segment = segmenter.push(frame, now);
        setSigning(segmenter.state === "signing" ? "signing" : "ready");
        if (segment) onSignRef.current(segment, aspect);
      };
      loop();
    } catch (e) {
      mine.stop();
      if (session.current !== mine) return;
      session.current = null;
      setStatus((e as Error)?.name === "NotAllowedError" ? "blocked" : "failed");
    }
  }, []);

  useEffect(() => () => session.current?.stop(), []);
  return { videoRef, overlayRef, status, signing, start, stop };
}

function draw(canvas: HTMLCanvasElement | null, video: HTMLVideoElement, frame: BodyFrame | null) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
  if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!frame) return;
  ctx.fillStyle = "#ffd34d";
  for (const hand of [frame.left, frame.right]) {
    for (const [x, y] of hand?.image ?? []) {
      ctx.beginPath();
      ctx.arc(x * canvas.width, y * canvas.height, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
