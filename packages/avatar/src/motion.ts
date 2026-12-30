/**
 * Motion data: one recorded sign as joint rotations over time, plus the compact binary "motion
 * pack" that ships with the app.
 *
 * A frame holds 7 body quaternions (head, both arms) and 22 angles per hand:
 *   - 4 fingers x (knuckle bend, spread, middle-joint bend, tip bend), in degrees
 *   - thumb: 3 segments x (yaw, pitch) of the segment's direction in its parent's frame, in degrees
 */
import * as THREE from "three";
import { FINGERS, fingerBoneNames, type Side } from "./bones.js";

export const BODY_TRACKS = [
  "head",
  "leftUpperArm",
  "leftLowerArm",
  "leftHand",
  "rightUpperArm",
  "rightLowerArm",
  "rightHand",
] as const;
export const HAND_ANGLES = 22;
export const SIDES = ["left", "right"] as const satisfies readonly Side[];
const BODY_VALUES = BODY_TRACKS.length * 4;
/** Bytes per frame in a pack: int16 quaternions + int8 angles stored as degrees / 1.5. */
export const FRAME_BYTES = BODY_VALUES * 2 + HAND_ANGLES * 2;
const ANGLE_STEP = 1.5;

export interface Motion {
  fps: number;
  frames: number;
  /** frames x 7 x 4 (x, y, z, w) */
  body: Float32Array;
  /** frames x 2 x 22 degrees (left hand first) */
  hands: Float32Array;
}

export type BonePose = Map<string, THREE.Quaternion>;

export interface MotionPackEntry {
  /** First frame of the clip inside the pack. */
  start: number;
  frames: number;
}

export interface MotionPackIndex {
  version: number;
  sign_language: string;
  fps: number;
  license: string;
  attribution: string;
  source_url: string;
  clips: Record<string, MotionPackEntry>;
  /** Fingerspelling: letter or digit string -> clip id. */
  letters: Record<string, string>;
  numbers: Record<string, string>;
}

export function encodeMotion(m: Motion): Uint8Array {
  const out = new Uint8Array(m.frames * FRAME_BYTES);
  const view = new DataView(out.buffer);
  for (let f = 0; f < m.frames; f++) {
    let o = f * FRAME_BYTES;
    for (let i = 0; i < BODY_VALUES; i++, o += 2) {
      const v = THREE.MathUtils.clamp(m.body[f * BODY_VALUES + i]!, -1, 1);
      view.setInt16(o, Math.round(v * 32767), true);
    }
    for (let i = 0; i < HAND_ANGLES * 2; i++, o++) {
      const v = Math.round(m.hands[f * HAND_ANGLES * 2 + i]! / ANGLE_STEP);
      view.setInt8(o, THREE.MathUtils.clamp(v, -127, 127));
    }
  }
  return out;
}

export function decodeMotion(bytes: Uint8Array, fps: number): Motion {
  const frames = Math.floor(bytes.byteLength / FRAME_BYTES);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const body = new Float32Array(frames * BODY_VALUES);
  const hands = new Float32Array(frames * HAND_ANGLES * 2);
  for (let f = 0; f < frames; f++) {
    let o = f * FRAME_BYTES;
    for (let i = 0; i < BODY_VALUES; i++, o += 2) {
      body[f * BODY_VALUES + i] = view.getInt16(o, true) / 32767;
    }
    for (let i = 0; i < HAND_ANGLES * 2; i++, o++) {
      hands[f * HAND_ANGLES * 2 + i] = view.getInt8(o) * ANGLE_STEP;
    }
  }
  return { fps, frames, body, hands };
}

/** All recorded signs of one sign language, decoded on demand. */
export class MotionLibrary {
  private readonly cache = new Map<string, Motion>();
  private readonly custom = new Map<string, Motion>();

  constructor(
    readonly index: MotionPackIndex,
    private readonly data: Uint8Array,
  ) {}

  /** For a sign language without recordings: it can still hold signs the user adds. */
  static empty(signLanguage: string): MotionLibrary {
    return new MotionLibrary(
      {
        version: 1,
        sign_language: signLanguage,
        fps: 15,
        license: "",
        attribution: "",
        source_url: "",
        clips: {},
        letters: {},
        numbers: {},
      },
      new Uint8Array(),
    );
  }

  /** `baseUrl` is the folder that holds `<lang>.index.json` and `<lang>.motion.bin`. */
  static async load(baseUrl: string, signLanguage: string): Promise<MotionLibrary> {
    const lang = signLanguage.toLowerCase();
    const base = baseUrl.replace(/\/$/, "");
    const [idx, bin] = await Promise.all([
      fetch(`${base}/${lang}.index.json`),
      fetch(`${base}/${lang}.motion.bin`),
    ]);
    if (!idx.ok || !bin.ok) throw new Error(`No motion pack for ${signLanguage}`);
    return new MotionLibrary(
      (await idx.json()) as MotionPackIndex,
      new Uint8Array(await bin.arrayBuffer()),
    );
  }

  /** Adds a sign the user recorded, e.g. one missing from the dictionary. */
  add(clipId: string, motion: Motion): void {
    this.custom.set(clipId, motion);
  }

  remove(clipId: string): void {
    this.custom.delete(clipId);
  }

  has(clipId: string): boolean {
    return this.custom.has(clipId) || clipId in this.index.clips;
  }

  get(clipId: string): Motion | undefined {
    const own = this.custom.get(clipId) ?? this.cache.get(clipId);
    if (own) return own;
    const e = this.index.clips[clipId];
    if (!e) return undefined;
    const from = e.start * FRAME_BYTES;
    const m = decodeMotion(this.data.subarray(from, from + e.frames * FRAME_BYTES), this.index.fps);
    this.cache.set(clipId, m);
    return m;
  }
}

const DEG = Math.PI / 180;
const _z = new THREE.Vector3(0, 0, 1);
const _y = new THREE.Vector3(0, 1, 0);

/** Unit direction for (yaw, pitch) in a frame where a straight finger points along `dir` x X. */
export function dirFromAngles(yaw: number, pitch: number, dir: 1 | -1): THREE.Vector3 {
  const cy = Math.cos(yaw * DEG);
  const cp = Math.cos(pitch * DEG);
  return new THREE.Vector3(dir * cy * cp, Math.sin(pitch * DEG), Math.sin(yaw * DEG) * cp);
}

export function anglesFromDir(v: THREE.Vector3, dir: 1 | -1): [number, number] {
  const n = v.clone().normalize();
  return [Math.atan2(n.z, dir * n.x) / DEG, Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)) / DEG];
}

/** Local rotations of a hand's 15 finger bones for 22 angles starting at `o`. */
export function handPose(
  a: ArrayLike<number>,
  o: number,
  side: Side,
  out: BonePose = new Map(),
): BonePose {
  const dir = side === "left" ? 1 : -1;
  const bend = (deg: number) => new THREE.Quaternion().setFromAxisAngle(_z, -dir * deg * DEG);
  FINGERS.forEach((finger, fi) => {
    const names = fingerBoneNames(side, finger);
    if (finger === "Thumb") {
      const rest = new THREE.Vector3(dir, 0, 0);
      names.forEach((name, s) => {
        const d = dirFromAngles(a[o + 16 + s * 2]!, a[o + 17 + s * 2]!, dir);
        out.set(name, new THREE.Quaternion().setFromUnitVectors(rest, d));
      });
      return;
    }
    const i = o + (fi - 1) * 4;
    const spread = new THREE.Quaternion().setFromAxisAngle(_y, -dir * a[i + 1]! * DEG);
    out.set(names[0]!, spread.multiply(bend(a[i]!)));
    out.set(names[1]!, bend(a[i + 2]!));
    out.set(names[2]!, bend(a[i + 3]!));
  });
  return out;
}

/** Bone rotations at normalized time `u` (0..1), interpolated between recorded frames. */
export function sampleMotion(m: Motion, u: number): BonePose {
  const x = THREE.MathUtils.clamp(u, 0, 1) * Math.max(0, m.frames - 1);
  const f0 = Math.floor(x);
  const f1 = Math.min(m.frames - 1, f0 + 1);
  const k = x - f0;
  const out: BonePose = new Map();
  BODY_TRACKS.forEach((name, i) => {
    const q0 = new THREE.Quaternion().fromArray(m.body, (f0 * BODY_TRACKS.length + i) * 4);
    const q1 = new THREE.Quaternion().fromArray(m.body, (f1 * BODY_TRACKS.length + i) * 4);
    out.set(name, q0.slerp(q1, k).normalize());
  });
  const angles = new Float32Array(HAND_ANGLES * 2);
  for (let i = 0; i < angles.length; i++) {
    const a0 = m.hands[f0 * angles.length + i]!;
    angles[i] = a0 + (m.hands[f1 * angles.length + i]! - a0) * k;
  }
  handPose(angles, 0, "left", out);
  handPose(angles, HAND_ANGLES, "right", out);
  return out;
}
