/**
 * Motion generator & co-articulation player (Section 7.4).
 *
 * `LexiconMotionGenerator` plays recorded signs from a `MotionLibrary`. A word without a recording
 * is spelled letter by letter: the avatar never makes up a movement for it.
 */
import * as THREE from "three";
import {
  entryAt,
  planFingerspelling,
  spelledText,
  type NonManualSignal,
  type SignScript,
  type Timeline,
  type TimelineEntry,
  type Token,
} from "@signbridge/sign-core";
import { aslLetterPose } from "./alphabet.js";
import {
  forearmTwist,
  handPose,
  sampleFace,
  sampleMotion,
  SIDES,
  type BonePose,
  type FaceState,
  type MotionLibrary,
} from "./motion.js";
import { neutralPose, type HumanoidRig } from "./rig.js";
import type { FaceControls } from "./avatar.js";
import { TWIST_BONES } from "./human.js";

/**
 * Where a clip comes from: `recorded` signers, `authored` by hand (ASL alphabet), or `none` when
 * there is nothing to show and the avatar stays at rest.
 */
export type ClipSource = "recorded" | "authored" | "none";

export interface MotionClip {
  clipId: string;
  source: ClipSource;
  /** Bone rotations at normalized time 0..1. */
  sample(u: number): BonePose;
  /** The recorded signer's face, when it was tracked. */
  face?(u: number): FaceState | null;
}

export interface MotionGenerator {
  readonly name: string;
  clipFor(token: Token, signLanguage: string): MotionClip;
}

const NEUTRAL: BonePose = (() => {
  const { pose, angles } = neutralPose();
  handPose(angles, 0, "left", pose);
  handPose(angles, 0, "right", pose);
  return pose;
})();

function blendPoses(a: BonePose, b: BonePose, k: number): BonePose {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out: BonePose = new Map();
  for (const name of new Set([...a.keys(), ...b.keys()])) {
    const qa = a.get(name) ?? new THREE.Quaternion();
    const qb = b.get(name) ?? new THREE.Quaternion();
    out.set(name, qa.clone().slerp(qb, k));
  }
  return out;
}

export class LexiconMotionGenerator implements MotionGenerator {
  readonly name = "recorded-lexicon@1.0.0";

  constructor(private readonly library?: MotionLibrary) {}

  /** Recordings are only used for their own sign language; alphabets and signs differ. */
  private libraryFor(signLanguage: string): MotionLibrary | undefined {
    return this.library?.index.sign_language === signLanguage ? this.library : undefined;
  }

  private recorded(clipId: string | undefined, signLanguage: string): MotionClip | undefined {
    const motion = clipId ? this.libraryFor(signLanguage)?.get(clipId) : undefined;
    if (!motion || !clipId) return undefined;
    return {
      clipId,
      source: "recorded",
      sample: (u) => sampleMotion(motion, u),
      face: (u) => sampleFace(motion, u),
    };
  }

  /** One letter or digit. The arm raise and drop at the ends of its recording are skipped. */
  private letter(ch: string, signLanguage: string): MotionClip | undefined {
    const index = this.libraryFor(signLanguage)?.index;
    const rec = this.recorded(index?.letters[ch] ?? index?.numbers[ch], signLanguage);
    if (rec)
      return { clipId: rec.clipId, source: rec.source, sample: (u) => rec.sample(0.3 + 0.4 * u) };
    const pose = signLanguage === "ASL" ? aslLetterPose(ch) : undefined;
    return pose ? { clipId: `asl:${ch}`, source: "authored", sample: () => pose } : undefined;
  }

  private spell(text: string, signLanguage: string): MotionClip {
    const plan = planFingerspelling(text, { signLanguage });
    const total = Math.max(1, plan.totalMs);
    const letters = plan.letters.flatMap((l) => {
      const clip = this.letter(l.char, signLanguage);
      return clip ? [{ clip, start: l.offsetMs / total, len: l.durationMs / total }] : [];
    });
    const clipId = `${signLanguage.toLowerCase()}:fs:${plan.text}`;
    const first = letters[0];
    if (!first) return { clipId, source: "none", sample: () => NEUTRAL };
    return {
      clipId,
      source: first.clip.source,
      sample: (u) => {
        let i = letters.length - 1;
        while (i > 0 && letters[i]!.start > u) i--;
        const cur = letters[i]!;
        const next = letters[i + 1];
        const k = THREE.MathUtils.clamp((u - cur.start) / cur.len, 0, 1);
        const pose = cur.clip.sample(k);
        return next && k > 0.6
          ? blendPoses(pose, next.clip.sample(0), easeInOut((k - 0.6) / 0.4))
          : pose;
      },
    };
  }

  clipFor(token: Token, signLanguage: string): MotionClip {
    if (token.type === "sign") {
      return (
        this.recorded(token.clip_id ?? undefined, signLanguage) ??
        this.spell(spelledText(token), signLanguage)
      );
    }
    if (token.type === "number") {
      return (
        this.recorded(this.libraryFor(signLanguage)?.index.numbers[token.value], signLanguage) ??
        this.spell(token.value, signLanguage)
      );
    }
    return this.spell(token.text, signLanguage);
  }
}

function easeInOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/** Head and eyes come alive a little: eyes stay on the viewer, forearms share the wrist's roll. */
function finishPose(rig: HumanoidRig): void {
  for (const side of SIDES) {
    const twist = rig.bones.get(TWIST_BONES[side]);
    const hand = rig.bones.get(`${side}Hand`);
    if (twist && hand) {
      twist.quaternion.identity().slerp(forearmTwist(hand.quaternion), 0.55);
    }
    const eye = rig.bones.get(`${side}Eye`);
    const head = rig.bones.get("head");
    if (eye && head) eye.quaternion.identity().slerp(head.quaternion.clone().invert(), 0.7);
  }
  rig.root.updateMatrixWorld(true);
}

export interface ActiveSignState {
  entry: TimelineEntry | undefined;
  activeNms: NonManualSignal[];
  source: ClipSource | undefined;
}

/**
 * Applies a synced timeline at time `t` (seconds) to a humanoid rig + face controls,
 * blending smoothly across adjacent tokens (co-articulation).
 */
export class TimelinePlayer {
  private generator: MotionGenerator;
  private readonly clipCache = new Map<string, MotionClip>();
  private nmsBySeg = new Map<string, NonManualSignal[]>();

  constructor(generator: MotionGenerator = new LexiconMotionGenerator()) {
    this.generator = generator;
  }

  /** Switch to another sign language's recordings. */
  setGenerator(generator: MotionGenerator): void {
    this.generator = generator;
    this.clipCache.clear();
  }

  loadScripts(scripts: SignScript[]): void {
    this.nmsBySeg.clear();
    for (const s of scripts) {
      for (const seg of s.segments) {
        this.nmsBySeg.set(seg.id, seg.nms);
      }
    }
  }

  clipFor(entry: TimelineEntry, signLanguage: string): MotionClip {
    const key = `${signLanguage}|${entry.clipId}`;
    let clip = this.clipCache.get(key);
    if (!clip) {
      clip = this.generator.clipFor(entry.token, signLanguage);
      this.clipCache.set(key, clip);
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
      // Relax with the arms down when between cues.
      for (const [name, qRest] of rig.restPose) {
        rig.bones.get(name)?.quaternion.slerp(NEUTRAL.get(name) ?? qRest, 0.12);
      }
      face.setBrows(0);
      face.setMouthOpen(0);
      face.setMouth(0.12, 0);
      finishPose(rig);
      return { entry: undefined, activeNms: [], source: undefined };
    }

    const dur = Math.max(1e-3, entry.tEnd - entry.tStart);
    const u = Math.max(0, Math.min(1, (t - entry.tStart) / dur));
    const clip = this.clipFor(entry, timeline.signLanguage);
    const idx = timeline.entries.indexOf(entry);
    const prev = timeline.entries[idx - 1];
    const next = timeline.entries[idx + 1];

    // Co-articulation: flow into the next sign, and raise / lower the arms at either end of a phrase.
    let pose = clip.sample(u);
    const lead = Math.min(0.3, 0.3 / dur);
    if ((!prev || entry.tStart - prev.tEnd > 0.25) && u < lead) {
      pose = blendPoses(NEUTRAL, pose, easeInOut(u / lead));
    }
    if (u > 1 - lead) {
      const k = easeInOut((u - (1 - lead)) / lead);
      const joined = next && next.tStart - entry.tEnd <= 0.25;
      const target = joined ? this.clipFor(next, timeline.signLanguage).sample(0) : NEUTRAL;
      pose = blendPoses(pose, target, k);
    }

    for (const [name, qRest] of rig.restPose) {
      rig.bones.get(name)?.quaternion.copy(pose.get(name) ?? qRest);
    }

    // The signer's own expression, fading in and out with the sign.
    const recordedFace = clip.face?.(u);
    const strength = Math.min(1, u / lead, (1 - u) / lead);

    // Apply NMS tracks (brows raise/furrow, head tilt/shake).
    const segNms = this.nmsBySeg.get(entry.segmentId) ?? [];
    const activeNms = segNms.filter(
      (n) => entry.tokenIndex >= n.from_token && entry.tokenIndex <= n.to_token,
    );
    let browVal = (recordedFace?.brow ?? 0) * strength;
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
    face.setMouthOpen((recordedFace?.mouthOpen ?? 0) * strength);
    face.setMouth(
      THREE.MathUtils.lerp(0.12, recordedFace?.smile ?? 0, strength),
      (recordedFace?.pucker ?? 0) * strength,
    );
    finishPose(rig);
    return { entry, activeNms, source: clip.source };
  }
}
