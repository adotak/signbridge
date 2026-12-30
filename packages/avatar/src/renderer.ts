/**
 * Browser renderer: owns the WebGL renderer, camera framing (waist-up, hands always in frame),
 * shadow-free lighting and the render loop. Respects `prefers-reduced-motion`.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { SignScript, Timeline } from "@signbridge/sign-core";
import type { Avatar, AvatarAppearance } from "./avatar.js";
import { loadHuman } from "./human.js";
import type { MotionLibrary } from "./motion.js";
import { createPlaceholderAvatar, DEFAULT_APPEARANCE } from "./placeholder.js";
import { LexiconMotionGenerator, TimelinePlayer, type ActiveSignState } from "./player.js";
import { applyNeutralPose, resetToRestPose } from "./rig.js";

export type PosePreset = "t-pose" | "neutral";

/** Handshapes must stay readable, so the picture is never drawn with fewer lines than this. */
export const MIN_RENDER_HEIGHT = 720;
const MAX_PIXEL_RATIO = 3;

export interface AvatarRendererOptions {
  background?: string;
  appearance?: Partial<AvatarAppearance>;
  pose?: PosePreset;
  /** Called about once per second with measured FPS. */
  onFps?: (fps: number) => void;
  /** A realistic signer (.glb). The simple built-in avatar is used if it can't be loaded. */
  modelUrl?: string;
  /** Called when the avatar can be seen; `false` if the simple one is standing in. */
  onReady?: (realistic: boolean) => void;
}

export interface AvatarRenderer {
  readonly avatar: Avatar;
  setBackground(color: string): void;
  setPose(p: PosePreset): void;
  setAppearance(a: Partial<AvatarAppearance>): void;
  /** Switch to another realistic signer, or to the simple built-in one (`undefined`). */
  setModel(url: string | undefined): Promise<boolean>;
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

/** Sharp enough for the screen, and never below `MIN_RENDER_HEIGHT` lines. */
export function renderPixelRatio(cssHeight: number, screenRatio: number): number {
  const wanted = Math.max(
    Math.min(screenRatio || 1, 2),
    MIN_RENDER_HEIGHT / Math.max(1, cssHeight),
  );
  return Math.min(MAX_PIXEL_RATIO, wanted);
}

export function createAvatarRenderer(
  canvas: HTMLCanvasElement,
  opts: AvatarRendererOptions = {},
): AvatarRenderer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.shadowMap.enabled = false; // never cast shadows over hands/face
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(opts.background ?? "#f4f1e8");

  // Soft studio light all round, with a warm key and a cool rim that separates hands from clothes.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = studio.texture;
  scene.environmentIntensity = 0.55;
  const light = (color: string, power: number, at: [number, number, number]) => {
    const l = new THREE.DirectionalLight(color, power);
    l.position.set(...at);
    scene.add(l);
  };
  light("#fff1e2", 2.1, [1.1, 2.7, 2.6]);
  light("#dfeaff", 0.7, [-1.8, 1.8, 1.6]);
  light("#ffffff", 0.9, [-0.6, 2.4, -2.2]);

  let appearance: AvatarAppearance = { ...DEFAULT_APPEARANCE, ...opts.appearance };
  let avatar: Avatar = createPlaceholderAvatar(appearance);
  avatar.object.visible = !opts.modelUrl; // don't flash the simple avatar while the model loads
  scene.add(avatar.object);
  const player = new TimelinePlayer();

  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 20);
  const target = new THREE.Vector3(0, 1.46, 0);
  let zoom = 1;
  let pose: PosePreset = opts.pose ?? "t-pose";
  let disposed = false;

  const frame = () => {
    // T-pose spans ~1.7 m wide; neutral fits a narrower waist-up frame.
    const width = pose === "t-pose" ? 1.9 : 0.95;
    const aspect = camera.aspect || 1;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const distForWidth = width / 2 / Math.tan(vFov / 2) / aspect;
    const distForHeight = 0.94 / 2 / Math.tan(vFov / 2);
    const dist = Math.max(distForWidth, distForHeight) / zoom;
    camera.position.set(0, target.y + 0.04, dist);
    camera.lookAt(target);
  };

  const applyPose = (p: PosePreset) => {
    pose = p;
    if (p === "t-pose") resetToRestPose(avatar.rig);
    else applyNeutralPose(avatar.rig);
    frame();
  };
  applyPose(pose);

  let wantedModel = 0;
  const setModel = async (url: string | undefined): Promise<boolean> => {
    const mine = ++wantedModel;
    try {
      const next = url ? await loadHuman(url) : createPlaceholderAvatar(appearance);
      if (disposed || mine !== wantedModel) {
        next.dispose();
        return false;
      }
      scene.remove(avatar.object);
      avatar.dispose();
      avatar = next;
      avatar.setAppearance(appearance);
      scene.add(avatar.object);
      applyPose(pose);
      return Boolean(url);
    } catch {
      if (mine === wantedModel) avatar.object.visible = true;
      return false;
    }
  };
  if (opts.modelUrl) {
    void setModel(opts.modelUrl).then((ok) => !disposed && opts.onReady?.(ok));
  } else {
    opts.onReady?.(false);
  }

  const reduceMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let raf = 0;
  let frames = 0;
  let last = performance.now();
  let nextBlink = 2;
  const clock = new THREE.Clock();
  const breath = new THREE.Quaternion();
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const t = clock.getElapsedTime();
    if (!reduceMotion) {
      // Breathing and blinking, so the avatar never looks frozen.
      const chest = avatar.rig.bones.get("chest");
      chest?.quaternion.copy(breath.setFromAxisAngle(X_AXIS, Math.sin(t * 1.5) * 0.006));
      const since = t - nextBlink;
      if (since > 0) {
        avatar.face.setBlink(Math.sin(Math.min(1, since / BLINK_S) * Math.PI));
        if (since > BLINK_S) nextBlink = t + 2.2 + Math.random() * 3.5;
      }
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

  return {
    get avatar() {
      return avatar;
    },
    setBackground(c) {
      scene.background = new THREE.Color(c);
    },
    setPose: applyPose,
    setAppearance(a) {
      appearance = { ...appearance, ...a };
      avatar.setAppearance(a);
    },
    setModel,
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
      renderer.setPixelRatio(renderPixelRatio(h, window.devicePixelRatio));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      frame();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      avatar.dispose();
      studio.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const BLINK_S = 0.16;
