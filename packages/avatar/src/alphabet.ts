/**
 * American manual alphabet (ASL) and digits, written by hand from the standard one-handed chart.
 *
 * STUB: these are static handshapes, not recordings, and no Deaf ASL signer has reviewed them.
 * J and Z are drawn in the air in real ASL; here only their handshape is shown.
 * PSL does not use this file: its letters are real recordings from the motion pack.
 */
import * as THREE from "three";
import { HAND_ANGLES, handPose, type BonePose } from "./motion.js";
import { armPose, handRotation } from "./retarget.js";
import { neutralPose, shoulderPosition } from "./rig.js";

type FingerBend = readonly [knuckle: number, spread: number, middle: number, tip: number];
const UP: FingerBend = [0, 0, 0, 0];
const FIST: FingerBend = [85, 0, 100, 60];
const CURVE: FingerBend = [35, 0, 45, 30];
const HOOK: FingerBend = [10, 0, 95, 50];
const PINCH: FingerBend = [55, 0, 55, 25];
const spread = (deg: number): FingerBend => [0, deg, 0, 0];

type ThumbBend = readonly [number, number, number, number, number, number];
const T_SIDE: ThumbBend = [25, 0, -10, 0, -5, 0]; // beside the index finger
const T_OUT: ThumbBend = [75, 0, 0, 0, 0, 0]; // straight out to the side
const T_ACROSS: ThumbBend = [20, -50, -50, -5, -35, 0]; // folded over the palm or fingers
const T_TIP: ThumbBend = [30, -50, -12, -10, -10, 0]; // reaching to meet the fingertips
const T_CURVE: ThumbBend = [50, -45, -10, 0, -5, 0];

interface Handshape {
  fingers: readonly [FingerBend, FingerBend, FingerBend, FingerBend];
  thumb: ThumbBend;
  /** Where the fingers point. */
  point?: "up" | "side" | "down";
}

const s = (
  i: FingerBend,
  m: FingerBend,
  r: FingerBend,
  l: FingerBend,
  thumb: ThumbBend,
  point: Handshape["point"] = "up",
): Handshape => ({ fingers: [i, m, r, l], thumb, point });

const SHAPES: Record<string, Handshape> = {
  A: s(FIST, FIST, FIST, FIST, T_SIDE),
  B: s(UP, UP, UP, UP, T_ACROSS),
  C: s(CURVE, CURVE, CURVE, CURVE, T_CURVE),
  D: s(UP, PINCH, PINCH, PINCH, T_TIP),
  E: s([60, 0, 100, 40], [60, 0, 100, 40], [60, 0, 100, 40], [60, 0, 100, 40], T_ACROSS),
  F: s(PINCH, spread(0), spread(-6), spread(-14), T_TIP),
  G: s(UP, FIST, FIST, FIST, T_SIDE, "side"),
  H: s(UP, UP, FIST, FIST, T_ACROSS, "side"),
  I: s(FIST, FIST, FIST, UP, T_ACROSS),
  J: s(FIST, FIST, FIST, UP, T_ACROSS),
  K: s(spread(6), [35, 0, 0, 0], FIST, FIST, [35, -35, 0, 0, 0, 0]),
  L: s(UP, FIST, FIST, FIST, T_OUT),
  M: s([75, 0, 60, 30], [75, 0, 60, 30], [75, 0, 60, 30], FIST, [10, -60, -40, 0, -20, 0]),
  N: s([75, 0, 60, 30], [75, 0, 60, 30], FIST, FIST, [15, -60, -35, 0, -15, 0]),
  O: s(PINCH, PINCH, PINCH, PINCH, T_TIP),
  P: s(spread(6), [45, 0, 0, 0], FIST, FIST, [35, -35, 0, 0, 0, 0], "down"),
  Q: s(UP, FIST, FIST, FIST, T_SIDE, "down"),
  R: s(spread(-10), spread(10), FIST, FIST, T_ACROSS),
  S: s(FIST, FIST, FIST, FIST, T_ACROSS),
  T: s([70, 0, 85, 40], FIST, FIST, FIST, [25, -40, -15, 0, 0, 0]),
  U: s(UP, UP, FIST, FIST, T_ACROSS),
  V: s(spread(14), spread(-10), FIST, FIST, T_ACROSS),
  W: s(spread(14), UP, spread(-14), FIST, T_ACROSS),
  X: s(HOOK, FIST, FIST, FIST, T_ACROSS),
  Y: s(FIST, FIST, FIST, spread(-18), T_OUT),
  Z: s(UP, FIST, FIST, FIST, T_ACROSS),
  "0": s(PINCH, PINCH, PINCH, PINCH, T_TIP),
  "1": s(UP, FIST, FIST, FIST, T_ACROSS),
  "2": s(spread(14), spread(-10), FIST, FIST, T_ACROSS),
  "3": s(spread(14), spread(-10), FIST, FIST, T_OUT),
  "4": s(spread(16), spread(5), spread(-5), spread(-16), T_ACROSS),
  "5": s(spread(16), spread(5), spread(-5), spread(-16), T_OUT),
  "6": s(spread(12), UP, spread(-12), PINCH, T_TIP),
  "7": s(spread(12), UP, PINCH, spread(-16), T_TIP),
  "8": s(spread(12), PINCH, spread(-5), spread(-16), T_TIP),
  "9": s(PINCH, UP, spread(-6), spread(-14), T_TIP),
};

export const ASL_CHARACTERS = Object.keys(SHAPES);

/** [finger direction, thumb direction] in avatar space; wrist offset from the right shoulder. */
const PLACEMENT: Record<
  NonNullable<Handshape["point"]>,
  { fingers: THREE.Vector3; thumb: THREE.Vector3; wrist: THREE.Vector3 }
> = {
  up: {
    fingers: new THREE.Vector3(0, 1, 0.05),
    thumb: new THREE.Vector3(1, 0, 0),
    wrist: new THREE.Vector3(-0.08, -0.04, 0.24),
  },
  side: {
    fingers: new THREE.Vector3(1, 0.05, 0.1),
    thumb: new THREE.Vector3(0, 1, 0),
    wrist: new THREE.Vector3(-0.06, -0.02, 0.26),
  },
  down: {
    fingers: new THREE.Vector3(0.1, -1, 0.5),
    thumb: new THREE.Vector3(1, 0, 0),
    wrist: new THREE.Vector3(-0.06, 0.04, 0.24),
  },
};

export function aslLetterPose(ch: string): BonePose | undefined {
  const shape = SHAPES[ch];
  if (!shape) return undefined;
  const { pose, angles } = neutralPose();
  const { fingers, thumb, wrist } = PLACEMENT[shape.point ?? "up"];
  const shoulder = shoulderPosition("right");
  const arm = armPose(
    "right",
    shoulder.clone().add(wrist),
    shoulder.clone().add(new THREE.Vector3(-0.12, -0.3, 0)),
    handRotation("right", fingers, thumb),
  );
  arm.forEach((q, bone) => pose.set(bone, q));
  const right = [...shape.fingers.flat(), ...shape.thumb];
  if (right.length !== HAND_ANGLES) throw new Error(`Bad handshape for ${ch}`);
  handPose(angles, 0, "left", pose);
  handPose(right, 0, "right", pose);
  return pose;
}
