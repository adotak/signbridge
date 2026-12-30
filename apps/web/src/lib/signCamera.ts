/**
 * Camera tracking on the device: video in, body and hand points out. No image leaves the browser.
 */
import type { BodyFrame, HandLandmarks, Point3 } from "@signbridge/avatar";
import type { HandLandmarker, PoseLandmarker } from "@mediapipe/tasks-vision";
import { MODELS } from "./models.mjs";

export interface SignTracker {
  /** Null while no person is in view. */
  track(video: HTMLVideoElement, timeMs: number): BodyFrame | null;
  close(): void;
}

async function modelPath(m: { file: string; url: string }): Promise<string> {
  const local = `/models/${m.file}`;
  try {
    const res = await fetch(local, { method: "HEAD" });
    if (res.ok && !res.headers.get("content-type")?.includes("html")) return local;
  } catch {
    // Not stored locally: use Google's copy.
  }
  return m.url;
}

const SLOW_FRAME_MS = 150;

const point = (p: { x: number; y: number; z: number }): Point3 => [p.x, p.y, p.z];

export async function createSignTracker(): Promise<SignTracker> {
  const vision = await import("@mediapipe/tasks-vision");
  const files = {
    wasmLoaderPath: "/mediapipe/vision_wasm_internal.js",
    wasmBinaryPath: "/mediapipe/vision_wasm_internal.wasm",
  };
  const [handModel, poseModel] = await Promise.all([
    modelPath(MODELS.hand),
    modelPath(MODELS.pose),
  ]);

  const create = async (delegate: "GPU" | "CPU") => {
    const hands = await vision.HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: handModel, delegate },
      runningMode: "VIDEO",
      numHands: 2,
      minHandDetectionConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });
    const pose = await vision.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: poseModel, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
    });
    return { hands, pose };
  };
  type Models = { hands: HandLandmarker; pose: PoseLandmarker };
  const closeAll = (m: Models) => {
    m.hands.close();
    m.pose.close();
  };
  let onGpu = true;
  let models: Models = await create("GPU").catch(() => {
    onGpu = false;
    return create("CPU");
  });

  let last = -1;
  let closed = false;
  // Without a real graphics chip the "GPU" is emulated and far slower than the processor.
  let slowFrames = 0;
  const watchSpeed = (ms: number) => {
    if (!onGpu) return;
    slowFrames = ms > SLOW_FRAME_MS ? slowFrames + 1 : 0;
    if (slowFrames < 3) return;
    onGpu = false;
    void create("CPU").then((cpu) => {
      if (closed) return closeAll(cpu);
      const old = models;
      models = cpu;
      last = -1;
      closeAll(old);
    });
  };

  return {
    track(video, timeMs) {
      if (video.readyState < 2 || !video.videoWidth) return null;
      const began = performance.now();
      const t = Math.max(last + 1, Math.round(timeMs)); // MediaPipe needs increasing times
      last = t;
      const pose = models.pose.detectForVideo(video, t);
      const body = pose.landmarks[0];
      const world = pose.worldLandmarks[0];
      if (!body || !world) return null;
      const hands = models.hands.detectForVideo(video, t);
      watchSpeed(performance.now() - began);
      const frame: BodyFrame = { pose: body.map(point), poseWorld: world.map(point) };
      const aspect = video.videoWidth / video.videoHeight;
      // Give each hand to the nearer wrist: MediaPipe's own left/right depends on mirroring.
      const found = hands.landmarks.map(
        (lm, i): { side: Record<"left" | "right", number>; hand: HandLandmarks } => {
          const to = (k: number) =>
            Math.hypot((lm[0]!.x - body[k]!.x) * aspect, lm[0]!.y - body[k]!.y);
          return {
            side: { left: to(15), right: to(16) },
            hand: { image: lm.map(point), world: hands.worldLandmarks[i]!.map(point) },
          };
        },
      );
      const [a, b] = found;
      if (a && b) {
        const straight = a.side.left + b.side.right <= a.side.right + b.side.left;
        frame.left = straight ? a.hand : b.hand;
        frame.right = straight ? b.hand : a.hand;
      } else if (a) {
        frame[a.side.left < a.side.right ? "left" : "right"] = a.hand;
      }
      return frame;
    },
    close() {
      closed = true;
      closeAll(models);
    },
  };
}
