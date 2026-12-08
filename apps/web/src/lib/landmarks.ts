/**
 * On-device landmark extraction & normalization (Section 7.7).
 * Privacy-first: raw webcam video never leaves the browser; only 21x3 normalized landmarks
 * are forwarded for recognition.
 */

export type LandmarkPoint = [number, number, number];
export type LandmarkFrame = LandmarkPoint[];

/** Translate to wrist/shoulder midpoint & scale by span so coordinates are signer-invariant. */
export function normalizeHandFrame(points: LandmarkFrame): LandmarkFrame {
  if (points.length === 0) return [];
  const p0 = points[0]!;
  const p1 = points[1] ?? p0;
  const cx = (p0[0] + p1[0]) * 0.5;
  const cy = (p0[1] + p1[1]) * 0.5;
  const cz = (p0[2] + p1[2]) * 0.5;
  const dx = p0[0] - p1[0];
  const dy = p0[1] - p1[1];
  const dz = p0[2] - p1[2];
  const scale = Math.max(1e-3, Math.hypot(dx, dy, dz));
  return points.map(([x, y, z]) => [(x - cx) / scale, (y - cy) / scale, (z - cz) / scale]);
}

export interface MediaPipeSession {
  detectFromVideo(video: HTMLVideoElement, timestampMs: number): LandmarkFrame | null;
  close(): void;
}

/**
 * Attempt to load MediaPipe Tasks Vision in-browser. Returns null when running offline or
 * in headless/test browsers without WASM assets (caller falls back to demo/manual frames).
 */
export async function tryCreateMediaPipeHandSession(): Promise<MediaPipeSession | null> {
  try {
    // Load via CDN runtime URL only if available in browser; never fail build if absent.
    const visionUrl =
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const vision = (await import(/* webpackIgnore: true */ visionUrl)) as any;
    const fileset = await vision.FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm",
    );
    const landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
      },
      runningMode: "VIDEO",
      numHands: 2,
    });
    return {
      detectFromVideo(video: HTMLVideoElement, ts: number) {
        const res = landmarker.detectForVideo(video, ts);
        const hand = res?.landmarks?.[0];
        if (!hand || !Array.isArray(hand)) return null;
        return normalizeHandFrame(
          hand.map((p: { x: number; y: number; z: number }) => [p.x, p.y, p.z]),
        );
      },
      close() {
        landmarker.close?.();
      },
    };
  } catch {
    return null;
  }
}
