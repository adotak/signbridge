/**
 * Browser renderer: owns the WebGL renderer, camera framing (waist-up, hands always in frame),
 * shadow-free lighting and the render loop. Respects `prefers-reduced-motion`.
 */
import * as THREE from "three";
import type { SignScript, Timeline } from "@signbridge/sign-core";
import {
  createPlaceholderAvatar,
  DEFAULT_APPEARANCE,
  type AvatarAppearance,
  type PlaceholderAvatar,
} from "./placeholder.js";
import type { MotionLibrary } from "./motion.js";
import { LexiconMotionGenerator, TimelinePlayer, type ActiveSignState } from "./player.js";
import { applyNeutralPose, resetToRestPose } from "./rig.js";

export type PosePreset = "t-pose" | "neutral";

export interface AvatarRendererOptions {
  background?: string;
  appearance?: Partial<AvatarAppearance>;
  pose?: PosePreset;
  /** Called about once per second with measured FPS. */
  onFps?: (fps: number) => void;
}

export interface AvatarRenderer {
  avatar: PlaceholderAvatar;
  setBackground(color: string): void;
  setPose(p: PosePreset): void;
  setAppearance(a: Partial<AvatarAppearance>): void;
  /** Zoom 1 = waist-up framing; >1 zooms toward the signing space. */
  setZoom(z: number): void;
  /** Load scripts for NMS tracks and sync the avatar to media time `t` (seconds). */
  loadScripts(scripts: SignScript[]): void;
  syncTime(timeline: Timeline, t: number): ActiveSignState;
  /** Recorded signs to play. Until this is set the avatar can only stand still or spell in ASL. */
  setLibrary(library: MotionLibrary | undefined): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export function createAvatarRenderer(
  canvas: HTMLCanvasElement,
  opts: AvatarRendererOptions = {},
): AvatarRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = false; // never cast shadows over hands/face
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.background ?? "#f4f1e8");

  // Even, frontal lighting.
  scene.add(new THREE.HemisphereLight("#ffffff", "#b9aea4", 1.9));
  const key = new THREE.DirectionalLight("#fff6ea", 1.9);
  key.position.set(0.9, 2.6, 2.4);
  scene.add(key);

  const avatar = createPlaceholderAvatar({ ...DEFAULT_APPEARANCE, ...opts.appearance });
  scene.add(avatar.object);
  const player = new TimelinePlayer();

  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 20);
  const target = new THREE.Vector3(0, 1.41, 0);
  let zoom = 1;
  let pose: PosePreset = opts.pose ?? "t-pose";

  const frame = () => {
    // T-pose spans ~1.4 m wide; neutral fits a narrower waist-up frame.
    const width = pose === "t-pose" ? 1.7 : 0.9;
    const aspect = camera.aspect || 1;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const distForWidth = width / 2 / Math.tan(vFov / 2) / aspect;
    const distForHeight = 0.82 / 2 / Math.tan(vFov / 2);
    const dist = Math.max(distForWidth, distForHeight) / zoom;
    camera.position.set(0, target.y + 0.03, dist);
    camera.lookAt(target);
  };

  const applyPose = (p: PosePreset) => {
    pose = p;
    if (p === "t-pose") resetToRestPose(avatar.rig);
    else applyNeutralPose(avatar.rig);
    frame();
  };
  applyPose(pose);

  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let raf = 0;
  let frames = 0;
  let last = performance.now();
  const clock = new THREE.Clock();
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const t = clock.getElapsedTime();
    if (!reduceMotion) {
      // Subtle idle "breathing" so the avatar doesn't look frozen.
      avatar.rig.bones.get("chest")!.scale.y = 1 + Math.sin(t * 1.6) * 0.004;
    }
    renderer.render(scene, camera);
    frames++;
    const now = performance.now();
    if (now - last >= 1000) {
      opts.onFps?.(Math.round((frames * 1000) / (now - last)));
      frames = 0;
      last = now;
    }
  };
  loop();

  const api: AvatarRenderer = {
    avatar,
    setBackground(c) {
      scene.background = new THREE.Color(c);
    },
    setPose: applyPose,
    setAppearance: (a) => avatar.setAppearance(a),
    setZoom(z) {
      zoom = THREE.MathUtils.clamp(z, 1, 2.5);
      frame();
    },
    loadScripts(scripts) {
      player.loadScripts(scripts);
    },
    syncTime(timeline, t) {
      return player.applyAt(avatar.rig, avatar.face, timeline, t);
    },
    setLibrary(library) {
      player.setGenerator(new LexiconMotionGenerator(library));
    },
    resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      frame();
    },
    dispose() {
      cancelAnimationFrame(raf);
      avatar.dispose();
      renderer.dispose();
    },
  };
  return api;
}
