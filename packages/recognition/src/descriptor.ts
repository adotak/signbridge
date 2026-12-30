/**
 * A sign reduced to what tells signs apart: where each hand is relative to the shoulders, which way
 * it points, and what shape it makes, at 16 moments. Body size, camera distance and speed drop out.
 */
import * as THREE from "three";
import { activeRange, handShape, raisedFrames, SIDES, type BodyFrame } from "@signbridge/avatar";

export const STEPS = 16;
/** Per hand: present, position (2), finger direction (3), palm direction (3), shape (12). */
export const HAND_FEATURES = 21;
export const FEATURES = HAND_FEATURES * 2;
export const DESCRIPTOR_LENGTH = STEPS * FEATURES;

/** STEPS x (left hand, right hand) x HAND_FEATURES */
export type Descriptor = Float32Array;

function handFeatures(frame: BodyFrame, side: "left" | "right", aspect: number, width: number) {
  const hand = frame[side];
  if (!hand) return null;
  const dir = side === "left" ? 1 : -1;
  const midX = (frame.pose[11]![0] + frame.pose[12]![0]) / 2;
  const midY = (frame.pose[11]![1] + frame.pose[12]![1]) / 2;
  const { quat, angles } = handShape(hand.world, side);
  const point = new THREE.Vector3(dir, 0, 0).applyQuaternion(quat);
  const palm = new THREE.Vector3(0, -1, 0).applyQuaternion(quat);
  const inv = quat.clone().invert();
  const w = hand.world;
  const thumb = new THREE.Vector3(w[4]![0] - w[5]![0], w[5]![1] - w[4]![1], w[5]![2] - w[4]![2])
    .divideScalar(Math.max(0.03, Math.hypot(...[0, 1, 2].map((i) => w[9]![i]! - w[0]![i]!))))
    .applyQuaternion(inv);
  const knuckle = hand.image[9]!;
  return [
    1,
    ((knuckle[0] - midX) * aspect) / width,
    -(knuckle[1] - midY) / width,
    point.x,
    point.y,
    point.z,
    palm.x,
    palm.y,
    palm.z,
    ...[0, 4, 8, 12].flatMap((i) => [angles[i]! / 90, angles[i + 2]! / 90]),
    (angles[1]! - angles[5]!) / 25,
    dir * thumb.x,
    thumb.y,
    thumb.z,
  ];
}

/** Returns null when no hand was raised long enough to be a sign. */
export function describeSign(input: readonly BodyFrame[], aspect: number): Descriptor | null {
  const range = activeRange(input);
  if (!range) return null;
  const frames = input.slice(range[0], range[1] + 1);
  const widths = input
    .map((f) => Math.abs(f.pose[11]![0] - f.pose[12]![0]) * aspect)
    .sort((a, b) => a - b);
  const width = Math.max(0.05, widths[Math.floor(widths.length * 0.8)]!);
  const out = new Float32Array(DESCRIPTOR_LENGTH);

  SIDES.forEach((side, si) => {
    const up = raisedFrames(frames, side);
    if (up.filter(Boolean).length < Math.max(3, frames.length * 0.15)) return;
    const feats = frames.map((f, i) => (up[i] ? handFeatures(f, side, aspect, width) : null));
    const known = feats.flatMap((f, i) => (f ? [i] : []));
    for (let s = 0; s < STEPS; s++) {
      const x = (s / (STEPS - 1)) * (frames.length - 1);
      const after = known.find((k) => k >= x);
      const before = known.filter((k) => k <= x).pop();
      const a = before ?? after!;
      const b = after ?? before!;
      // The hand is down here if it isn't seen anywhere near this moment.
      if (Math.min(Math.abs(x - a), Math.abs(b - x)) > Math.max(3, frames.length * 0.15)) continue;
      const k = b === a ? 0 : (x - a) / (b - a);
      for (let j = 0; j < HAND_FEATURES; j++) {
        const va = feats[a]![j]!;
        out[(s * 2 + si) * HAND_FEATURES + j] = va + (feats[b]![j]! - va) * k;
      }
    }
  });
  return out;
}

/** The same sign made with the other hand, so left-handed signers are understood too. */
export function mirrorDescriptor(d: Descriptor): Descriptor {
  const out = new Float32Array(d.length);
  for (let s = 0; s < STEPS; s++) {
    for (let si = 0; si < 2; si++) {
      const from = (s * 2 + si) * HAND_FEATURES;
      const to = (s * 2 + (1 - si)) * HAND_FEATURES;
      for (let j = 0; j < HAND_FEATURES; j++) {
        out[to + j] = (j === 1 || j === 3 || j === 6 ? -1 : 1) * d[from + j]!;
      }
    }
  }
  return out;
}
