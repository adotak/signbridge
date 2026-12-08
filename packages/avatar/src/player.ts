/**
 * Motion generator & co-articulation player (Section 7.4).
 *
 * Strategy: Hybrid. `LexiconMotionGenerator` maps tokens -> procedural/keyframed pose clips
 * (clearly marked as placeholder poses until motion-capture / Deaf-reviewed clips exist),
 * and blends smoothly between consecutive poses using per-bone SLERP with eased timing
 * (no robotic resets to neutral).
 *
 * `NeuralMotionGeneratorStub` reserves the interface for future diffusion/transformer motion.
 */
import * as THREE from "three";
import {
  entryAt,
  planFingerspelling,
  type NonManualSignal,
  type SignScript,
  type Timeline,
  type TimelineEntry,
  type Token,
} from "@signbridge/sign-core";
import type { HumanoidRig } from "./rig.js";
import type { FaceControls } from "./placeholder.js";

export type BoneAnglesDeg = Record<string, [number, number, number]>;

export interface PoseKeyframe {
  /** Normalized time 0..1 within the clip. */
  t: number;
  bones: BoneAnglesDeg;
}

export interface MotionClip {
  clipId: string;
  keyframes: PoseKeyframe[];
  /** True when the clip is a deterministic placeholder rather than mocap/Deaf-validated. */
  isPlaceholder: boolean;
}

export interface MotionGenerator {
  readonly name: string;
  clipFor(token: Token, signLanguage: string): MotionClip;
}

/** Deterministic hash 0..1 so every gloss gets a consistent, repeatable placeholder motion. */
function hash01(str: string, salt: number): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

/** Base signing-space pose (elbows bent, hands in front of chest). */
const SIGNING_READY: BoneAnglesDeg = {
  leftUpperArm: [0, 15, -62],
  leftLowerArm: [0, -75, 0],
  rightUpperArm: [0, -15, 62],
  rightLowerArm: [0, 75, 0],
};

/** Hand-authored placeholder poses for a handful of high-frequency signs. */
const NAMED_SIGNS: Record<string, PoseKeyframe[]> = {
  HELLO: [
    {
      t: 0,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -25, 35],
        rightLowerArm: [0, 105, -20],
        rightHand: [0, 0, 15],
      },
    },
    {
      t: 0.6,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -15, 25],
        rightLowerArm: [0, 80, 10],
        rightHand: [0, 0, -15],
      },
    },
  ],
  "THANK-YOU": [
    {
      t: 0,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [-20, -35, 50],
        rightLowerArm: [0, 115, 0],
      },
    },
    {
      t: 0.7,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [-10, -20, 60],
        rightLowerArm: [0, 65, 0],
      },
    },
  ],
  YES: [
    {
      t: 0,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -20, 48],
        rightLowerArm: [0, 95, 0],
        rightHand: [25, 0, 0],
      },
    },
    {
      t: 0.5,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -20, 48],
        rightLowerArm: [0, 95, 0],
        rightHand: [-20, 0, 0],
      },
    },
  ],
  NO: [
    {
      t: 0,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -20, 50],
        rightLowerArm: [0, 90, 0],
        rightIndexProximal: [0, 0, -20],
        rightMiddleProximal: [0, 0, -20],
      },
    },
    {
      t: 0.5,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -20, 50],
        rightLowerArm: [0, 90, 0],
        rightIndexProximal: [0, 0, -75],
        rightMiddleProximal: [0, 0, -75],
      },
    },
  ],
  ME: [
    {
      t: 0.4,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [-15, -45, 55],
        rightLowerArm: [0, 120, 0],
        rightMiddleProximal: [0, 0, -85],
        rightRingProximal: [0, 0, -85],
        rightLittleProximal: [0, 0, -85],
      },
    },
  ],
  YOU: [
    {
      t: 0.4,
      bones: {
        ...SIGNING_READY,
        rightUpperArm: [0, -35, 55],
        rightLowerArm: [0, 55, 0],
        rightMiddleProximal: [0, 0, -85],
        rightRingProximal: [0, 0, -85],
        rightLittleProximal: [0, 0, -85],
      },
    },
  ],
};

/** Finger curl pattern (0 = extended, 1 = curled) for manual-alphabet letters (placeholder). */
function letterFingerCurls(ch: string): [number, number, number, number, number] {
  const code = ch.charCodeAt(0);
  return [
    code & 1 ? 0.2 : 0.8,
    code & 2 ? 0.1 : 0.85,
    code & 4 ? 0.15 : 0.85,
    code & 8 ? 0.2 : 0.85,
    code & 16 ? 0.15 : 0.85,
  ];
}

function fingerAnglesFor(ch: string): BoneAnglesDeg {
  const [th, idx, mid, ring, lit] = letterFingerCurls(ch);
  const f = (c: number): [number, number, number] => [0, 0, -c * 80];
  return {
    ...SIGNING_READY,
    rightUpperArm: [0, -18, 46],
    rightLowerArm: [0, 95, 0],
    rightThumbProximal: f(th * 0.7),
    rightIndexProximal: f(idx),
    rightIndexIntermediate: f(idx * 0.9),
    rightMiddleProximal: f(mid),
    rightMiddleIntermediate: f(mid * 0.9),
    rightRingProximal: f(ring),
    rightRingIntermediate: f(ring * 0.9),
    rightLittleProximal: f(lit),
    rightLittleIntermediate: f(lit * 0.9),
  };
}

export class LexiconMotionGenerator implements MotionGenerator {
  readonly name = "lexicon-placeholder@0.1.0";

  clipFor(token: Token, signLanguage: string): MotionClip {
    if (token.type === "fingerspell") {
      const plan = planFingerspelling(token.text, { signLanguage });
      const total = Math.max(1, plan.totalMs);
      const keyframes: PoseKeyframe[] = plan.letters.map((l) => ({
        t: l.offsetMs / total,
        bones: fingerAnglesFor(l.char),
      }));
      return {
        clipId: `${signLanguage.toLowerCase()}:fs:${token.text}`,
        keyframes: keyframes.length ? keyframes : [{ t: 0, bones: SIGNING_READY }],
        isPlaceholder: true,
      };
    }

    if (token.type === "number") {
      const digits = token.value.split("");
      const keyframes: PoseKeyframe[] = digits.map((d, i) => ({
        t: digits.length > 1 ? i / digits.length : 0.3,
        bones: fingerAnglesFor(d),
      }));
      return {
        clipId: `${signLanguage.toLowerCase()}:num:${token.value}`,
        keyframes,
        isPlaceholder: true,
      };
    }

    const named = NAMED_SIGNS[token.gloss];
    if (named) {
      return { clipId: token.sign_id ?? token.gloss, keyframes: named, isPlaceholder: true };
    }

    // STUB: deterministic procedural signing-space motion for unrecorded draft signs.
    const a = hash01(token.gloss, 1);
    const b = hash01(token.gloss, 2);
    const c = hash01(token.gloss, 3);
    const twoHanded = hash01(token.gloss, 4) > 0.45;
    const kf0: BoneAnglesDeg = {
      ...SIGNING_READY,
      rightUpperArm: [-15 + a * 30, -15 - b * 25, 38 + c * 24],
      rightLowerArm: [0, 75 + a * 40, -10 + b * 20],
      ...(twoHanded
        ? {
            leftUpperArm: [-15 + b * 30, 15 + a * 25, -38 - c * 24],
            leftLowerArm: [0, -75 - b * 40, 10 - a * 20],
          }
        : {}),
    };
    const kf1: BoneAnglesDeg = {
      ...SIGNING_READY,
      rightUpperArm: [-10 + c * 25, -25 + a * 20, 44 + b * 20],
      rightLowerArm: [0, 65 + c * 40, 10 - a * 20],
      ...(twoHanded
        ? {
            leftUpperArm: [-10 + a * 25, 25 - c * 20, -44 - b * 20],
            leftLowerArm: [0, -65 - a * 40, -10 + c * 20],
          }
        : {}),
    };
    return {
      clipId: token.sign_id ?? `${signLanguage.toLowerCase()}:gloss:${token.gloss}`,
      keyframes: [
        { t: 0.15, bones: kf0 },
        { t: 0.75, bones: kf1 },
      ],
      isPlaceholder: true,
    };
  }
}

/**
 * STUB: Future neural text/gloss -> pose generator (Section 7.4).
 * Delegates to LexiconMotionGenerator until a neural motion model is trained and validated.
 */
export class NeuralMotionGeneratorStub implements MotionGenerator {
  readonly name = "neural-motion-stub@0.0.0";
  private readonly fallback = new LexiconMotionGenerator();
  clipFor(token: Token, signLanguage: string): MotionClip {
    return this.fallback.clipFor(token, signLanguage);
  }
}

function easeInOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

const _euler = new THREE.Euler();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();

function anglesToQuat(deg: [number, number, number], target: THREE.Quaternion): THREE.Quaternion {
  _euler.set(
    THREE.MathUtils.degToRad(deg[0]),
    THREE.MathUtils.degToRad(deg[1]),
    THREE.MathUtils.degToRad(deg[2]),
    "XYZ",
  );
  return target.setFromEuler(_euler);
}

function sampleClip(clip: MotionClip, u: number): Map<string, THREE.Quaternion> {
  const kfs = clip.keyframes;
  const out = new Map<string, THREE.Quaternion>();
  if (kfs.length === 0) return out;
  if (kfs.length === 1 || u <= kfs[0]!.t) {
    for (const [bone, ang] of Object.entries(kfs[0]!.bones)) {
      out.set(bone, anglesToQuat(ang, new THREE.Quaternion()));
    }
    return out;
  }
  const last = kfs[kfs.length - 1]!;
  if (u >= last.t) {
    for (const [bone, ang] of Object.entries(last.bones)) {
      out.set(bone, anglesToQuat(ang, new THREE.Quaternion()));
    }
    return out;
  }
  let i = 0;
  while (i < kfs.length - 2 && kfs[i + 1]!.t < u) i++;
  const a = kfs[i]!;
  const b = kfs[i + 1]!;
  const alpha = easeInOut((u - a.t) / Math.max(1e-4, b.t - a.t));
  const boneNames = new Set([...Object.keys(a.bones), ...Object.keys(b.bones)]);
  for (const bone of boneNames) {
    const qa = a.bones[bone] ? anglesToQuat(a.bones[bone]!, _qA) : _qA.identity();
    const qb = b.bones[bone] ? anglesToQuat(b.bones[bone]!, _qB) : _qB.identity();
    out.set(bone, qa.clone().slerp(qb, alpha));
  }
  return out;
}

export interface ActiveSignState {
  entry: TimelineEntry | undefined;
  activeNms: NonManualSignal[];
}

/**
 * Applies a synced timeline at time `t` (seconds) to a humanoid rig + face controls,
 * blending smoothly across adjacent tokens (co-articulation).
 */
export class TimelinePlayer {
  private readonly generator: MotionGenerator;
  private readonly clipCache = new Map<string, MotionClip>();
  private nmsBySeg = new Map<string, NonManualSignal[]>();

  constructor(generator: MotionGenerator = new LexiconMotionGenerator()) {
    this.generator = generator;
  }

  loadScripts(scripts: SignScript[]): void {
    this.nmsBySeg.clear();
    for (const s of scripts) {
      for (const seg of s.segments) {
        this.nmsBySeg.set(seg.id, seg.nms);
      }
    }
  }

  private clipFor(entry: TimelineEntry, signLanguage: string): MotionClip {
    let clip = this.clipCache.get(entry.clipId);
    if (!clip) {
      clip = this.generator.clipFor(entry.token, signLanguage);
      this.clipCache.set(entry.clipId, clip);
    }
    return clip;
  }

  /**
   * Seek/update the rig to media time `t` (seconds).
   * Returns the active timeline entry and active non-manual signals.
   */
  applyAt(rig: HumanoidRig, face: FaceControls, timeline: Timeline, t: number): ActiveSignState {
    const entry = entryAt(timeline, t);
    if (!entry) {
      // Relax to signing-ready pose when between cues.
      for (const [name, qRest] of rig.restPose) {
        const bone = rig.bones.get(name);
        if (!bone) continue;
        const ready = SIGNING_READY[name];
        const target = ready ? anglesToQuat(ready, _qA) : qRest;
        bone.quaternion.slerp(target, 0.2);
      }
      face.setBrows(0);
      rig.root.updateMatrixWorld(true);
      return { entry: undefined, activeNms: [] };
    }

    const dur = Math.max(1e-3, entry.tEnd - entry.tStart);
    const u = Math.max(0, Math.min(1, (t - entry.tStart) / dur));
    const clip = this.clipFor(entry, timeline.signLanguage);
    const pose = sampleClip(clip, u);

    // Co-articulation: blend into the next token during the final 18% of this token.
    const idx = timeline.entries.indexOf(entry);
    const next = idx >= 0 ? timeline.entries[idx + 1] : undefined;
    if (next && next.tStart - entry.tEnd < 0.25 && u > 0.82) {
      const blend = easeInOut((u - 0.82) / 0.18);
      const nextPose = sampleClip(this.clipFor(next, timeline.signLanguage), 0);
      for (const [bone, qNext] of nextPose) {
        const qCur = pose.get(bone) ?? rig.restPose.get(bone)?.clone() ?? new THREE.Quaternion();
        pose.set(bone, qCur.clone().slerp(qNext, blend));
      }
    }

    for (const [name, qRest] of rig.restPose) {
      const bone = rig.bones.get(name);
      if (!bone) continue;
      bone.quaternion.copy(pose.get(name) ?? qRest);
    }

    // Apply NMS tracks (brows raise/furrow, head tilt/shake).
    const segNms = this.nmsBySeg.get(entry.segmentId) ?? [];
    const activeNms = segNms.filter(
      (n) => entry.tokenIndex >= n.from_token && entry.tokenIndex <= n.to_token,
    );
    let browVal = 0;
    const head = rig.bones.get("head");
    for (const n of activeNms) {
      if (n.track === "brows") {
        if (n.action === "raise") browVal = Math.max(browVal, n.intensity ?? 0.85);
        if (n.action === "furrow") browVal = Math.min(browVal, -(n.intensity ?? 0.85));
      }
      if (n.track === "head" && head) {
        if (n.action === "tilt_forward") head.rotateX(THREE.MathUtils.degToRad(10));
        if (n.action === "shake") head.rotateY(Math.sin(u * Math.PI * 4) * 0.28);
      }
    }
    face.setBrows(browVal);
    rig.root.updateMatrixWorld(true);
    return { entry, activeNms };
  }
}
