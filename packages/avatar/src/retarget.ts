/**
 * Turns body + hand landmarks (MediaPipe layout) into avatar motion.
 *
 * Used twice with the same code: by `data/signs/build.mjs` for the recorded PSL dictionary, and in
 * the browser when a user records a sign of their own.
 *
 * The hand's place in front of the body is what gives a sign its meaning, so hands are placed by
 * inverse kinematics from the image position relative to the shoulders, not by copying arm angles.
 */
import * as THREE from "three";
import {
  anglesFromDir,
  BODY_TRACKS,
  FACE_TRACKS,
  HAND_ANGLES,
  SIDES,
  type FaceState,
  type Motion,
} from "./motion.js";
import { neutralPose, PROPORTIONS, shoulderPosition, type Side } from "./rig.js";

export type Point3 = readonly [number, number, number];

export interface HandLandmarks {
  /** 21 points, normalized image coordinates. */
  image: readonly Point3[];
  /** 21 points, metres. */
  world: readonly Point3[];
}

export interface BodyFrame {
  /** 33 pose points, normalized image coordinates. */
  pose: readonly Point3[];
  /** 33 pose points, metres, hips at the origin. */
  poseWorld: readonly Point3[];
  left?: HandLandmarks | undefined;
  right?: HandLandmarks | undefined;
  /** The signer's expression, when the face was tracked too. */
  face?: FaceState | undefined;
}

export interface RetargetOptions {
  /** Source frame rate. */
  fps: number;
  /** Image width / height. */
  aspect: number;
  outFps?: number;
}

const POSE = {
  nose: 0,
  eyes: [2, 5],
  ears: { left: 7, right: 8 },
  shoulder: { left: 11, right: 12 },
  elbow: { left: 13, right: 14 },
  wrist: { left: 15, right: 16 },
} as const;

const v3 = (p: Point3) => new THREE.Vector3(p[0], -p[1], -p[2]); // to avatar axes: y up, z to viewer
const RAD = 180 / Math.PI;
const UP = new THREE.Vector3(0, 1, 0);
const median = (xs: readonly number[]) =>
  [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

/** Frames in which this hand is tracked and lifted out of its resting place. */
export function raisedFrames(frames: readonly BodyFrame[], side: Side): boolean[] {
  return frames.map((f) => {
    const hand = f[side];
    if (!hand) return false;
    const l = f.pose[POSE.shoulder.left]!;
    const r = f.pose[POSE.shoulder.right]!;
    const width = Math.max(0.05, Math.abs(l[0] - r[0]));
    const drop = (hand.image[9]![1] - (l[1] + r[1]) / 2) / width;
    return drop < 1.45;
  });
}

/** First and last frame of the actual sign: at least one hand is raised. */
export function activeRange(frames: readonly BodyFrame[]): [number, number] | null {
  const up = SIDES.map((s) => raisedFrames(frames, s));
  const idx = frames.map((_, i) => up.some((u) => u[i])).flatMap((on, i) => (on ? [i] : []));
  if (idx.length < 3) return null;
  return [idx[0]!, idx[idx.length - 1]!];
}

interface HandSample {
  /** Wrist relative to the shoulder midpoint, in shoulder widths (x, y up). */
  x: number;
  y: number;
  z: number;
  elbow: THREE.Vector3;
  quat: THREE.Quaternion;
  angles: number[];
}

function handBasis(u: THREE.Vector3, toIndex: THREE.Vector3): THREE.Matrix4 {
  const x = u.clone().normalize();
  const w = new THREE.Vector3().crossVectors(x, toIndex).normalize();
  const v = new THREE.Vector3().crossVectors(w, x);
  return new THREE.Matrix4().makeBasis(x, v, w);
}

/** World rotation of a hand whose fingers and thumb point the given ways. */
export function handRotation(
  side: Side,
  fingers: THREE.Vector3,
  thumb: THREE.Vector3,
): THREE.Quaternion {
  const dir = side === "left" ? 1 : -1;
  const rest = handBasis(new THREE.Vector3(dir, 0, 0), new THREE.Vector3(0, 0, 1));
  return new THREE.Quaternion().setFromRotationMatrix(
    handBasis(fingers, thumb).multiply(rest.transpose()),
  );
}

/** Orientation of the hand plus finger angles in the hand's own frame. */
export function handShape(
  world: readonly Point3[],
  side: Side,
): { quat: THREE.Quaternion; angles: number[] } {
  const dir = side === "left" ? 1 : -1;
  const p = world.map(v3);
  const knuckles = p[5]!.clone().add(p[9]!).add(p[13]!).add(p[17]!).multiplyScalar(0.25);
  const quat = handRotation(side, knuckles.sub(p[0]!), p[5]!.clone().sub(p[17]!));
  const inv = quat.clone().invert();
  const seg = (a: number, b: number) => p[b]!.clone().sub(p[a]!).normalize().applyQuaternion(inv);

  const clamp = THREE.MathUtils.clamp;
  const angles: number[] = [];
  for (const base of [5, 9, 13, 17]) {
    const prox = seg(base, base + 1);
    const mid = seg(base + 1, base + 2);
    const tip = seg(base + 2, base + 3);
    // Knuckle: bend toward the palm (-Y), spread sideways (Z).
    const bend = Math.atan2(-prox.y, dir * prox.x) * RAD;
    const spread = Math.asin(clamp(prox.z, -1, 1)) * RAD;
    const hinge = (a: THREE.Vector3, b: THREE.Vector3) => {
      const ang = a.angleTo(b) * RAD;
      const toPalm = new THREE.Vector3().crossVectors(a, b).z * -dir;
      return toPalm >= 0 ? ang : -ang * 0.3; // fingers barely bend backwards; mostly noise
    };
    angles.push(
      clamp(bend, -25, 100),
      // Spread means little once the finger points into the palm.
      clamp(spread, -22, 22) * Math.max(0, Math.cos((bend * Math.PI) / 180)),
      clamp(hinge(prox, mid), -5, 115),
      clamp(hinge(mid, tip), -5, 85),
    );
  }
  // Thumb: direction of each segment in its parent's frame.
  let parent = new THREE.Quaternion();
  const straight = new THREE.Vector3(dir, 0, 0);
  for (const [a, b] of [
    [1, 2],
    [2, 3],
    [3, 4],
  ] as const) {
    const local = seg(a, b).applyQuaternion(parent.clone().invert());
    const [yaw, pitch] = anglesFromDir(local, dir);
    angles.push(clamp(yaw, -100, 100), clamp(pitch, -85, 85));
    parent = parent.multiply(new THREE.Quaternion().setFromUnitVectors(straight, local));
  }
  return { quat, angles };
}

/** Two-bone IK. Returns the world directions of the upper and lower arm. */
function solveArm(
  shoulder: THREE.Vector3,
  target: THREE.Vector3,
  elbowHint: THREE.Vector3,
): [THREE.Vector3, THREE.Vector3] {
  const { upperArm: a, lowerArm: b } = PROPORTIONS;
  const to = target.clone().sub(shoulder);
  const d = THREE.MathUtils.clamp(to.length(), Math.abs(a - b) + 0.03, (a + b) * 0.995);
  const axis = to.normalize();
  const pole = elbowHint.clone().sub(shoulder);
  pole.addScaledVector(axis, -pole.dot(axis));
  if (pole.lengthSq() < 1e-5) pole.set(0, -1, -0.2).addScaledVector(axis, axis.y);
  pole.normalize();
  const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const elbow = axis
    .clone()
    .multiplyScalar(a * cos)
    .addScaledVector(pole, a * Math.sqrt(1 - cos * cos));
  const wrist = axis.multiplyScalar(d);
  return [elbow.clone().normalize(), wrist.sub(elbow).normalize()];
}

/**
 * Local arm rotations that put the wrist at `target` with the given world hand rotation.
 *
 * The upper arm is rolled so that the elbow bends forward around its own Y axis, as a real one
 * does. Any roll of the forearm then shows up in the hand's rotation (see `forearmTwist`).
 */
export function armPose(
  side: Side,
  target: THREE.Vector3,
  elbowHint: THREE.Vector3,
  hand: THREE.Quaternion,
): Map<string, THREE.Quaternion> {
  const dir = side === "left" ? 1 : -1;
  const shoulder = shoulderPosition(side);
  const [u, l] = solveArm(shoulder, target, elbowHint);
  const hinge = new THREE.Vector3().crossVectors(u, l);
  if (hinge.lengthSq() < 1e-4) {
    hinge.crossVectors(u, shoulder.clone().sub(elbowHint)); // straight arm: use where it would bend
  }
  const x = u.clone().multiplyScalar(dir);
  const y = hinge.normalize().multiplyScalar(-dir);
  const upper = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)),
  );
  const lower = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -dir * u.angleTo(l),
  );
  return new Map([
    [`${side}UpperArm`, upper],
    [`${side}LowerArm`, lower],
    [`${side}Hand`, upper.clone().multiply(lower).invert().multiply(hand)],
  ]);
}

function gaussian<T>(items: T[], blend: (window: { item: T; w: number }[]) => T): T[] {
  const kernel = [0.06, 0.24, 0.4, 0.24, 0.06];
  return items.map((_, i) =>
    blend(
      kernel.flatMap((w, k) => {
        const item = items[i + k - 2];
        return item === undefined ? [] : [{ item, w }];
      }),
    ),
  );
}

const smoothNumbers = (xs: number[]) =>
  gaussian(xs, (win) => {
    const total = win.reduce((s, x) => s + x.w, 0);
    return win.reduce((s, x) => s + x.item * x.w, 0) / total;
  });

function smoothQuats(qs: THREE.Quaternion[]): THREE.Quaternion[] {
  return gaussian(qs, (win) => {
    const ref = win[Math.floor(win.length / 2)]!.item;
    const sum = new THREE.Vector4(0, 0, 0, 0);
    for (const { item, w } of win) {
      const s = item.dot(ref) < 0 ? -w : w;
      sum.x += item.x * s;
      sum.y += item.y * s;
      sum.z += item.z * s;
      sum.w += item.w * s;
    }
    return new THREE.Quaternion(sum.x, sum.y, sum.z, sum.w).normalize();
  });
}

/** Fill untracked frames between two tracked ones; hold the nearest one at the ends. */
function fillGaps(samples: (HandSample | null)[]): HandSample[] | null {
  const known = samples.flatMap((s, i) => (s ? [i] : []));
  if (known.length === 0) return null;
  return samples.map((s, i) => {
    if (s) return s;
    const next = known.find((k) => k > i);
    const prev = known.filter((k) => k < i).pop();
    if (prev === undefined) return samples[next!]!;
    if (next === undefined) return samples[prev]!;
    const a = samples[prev]!;
    const b = samples[next]!;
    const k = (i - prev) / (next - prev);
    const mix = (p: number, q: number) => p + (q - p) * k;
    return {
      x: mix(a.x, b.x),
      y: mix(a.y, b.y),
      z: mix(a.z, b.z),
      elbow: a.elbow.clone().lerp(b.elbow, k),
      quat: a.quat.clone().slerp(b.quat, k),
      angles: a.angles.map((v, j) => mix(v, b.angles[j]!)),
    };
  });
}

/** Returns null when no hand is raised long enough to be a sign. */
export function retarget(input: readonly BodyFrame[], opts: RetargetOptions): Motion | null {
  const range = activeRange(input);
  if (!range) return null;
  const frames = input.slice(range[0], range[1] + 1);
  const n = frames.length;
  const outFps = opts.outFps ?? opts.fps;

  // Turning of the upper body. A small constant angle is just the camera's position.
  const heading = (f: BodyFrame, l: number, r: number) => {
    const across = v3(f.poseWorld[l]!).sub(v3(f.poseWorld[r]!));
    return -Math.atan2(across.z, across.x);
  };
  const ownTurn = input.map((f) => heading(f, 11, 12));
  const camera = THREE.MathUtils.clamp(median(ownTurn), -0.1, 0.25);
  const turn = smoothNumbers(
    smoothNumbers(
      ownTurn.slice(range[0], range[1] + 1).map((a) => {
        const v = THREE.MathUtils.clamp(a - camera, -0.8, 0.8);
        return Math.sign(v) * Math.max(0, Math.abs(v) - 0.06); // leave out tracking wobble
      }),
    ),
  );

  // Turning sideways shrinks the shoulders; use their width as seen from the front.
  const widths = input
    .map((f, i) => {
      const seen = Math.abs(f.pose[11]![0] - f.pose[12]![0]) * opts.aspect;
      return seen / Math.cos(THREE.MathUtils.clamp(ownTurn[i]! - camera, -0.8, 0.8));
    })
    .sort((a, b) => a - b);
  const width = Math.max(0.05, widths[Math.floor(widths.length * 0.8)]!);
  const scale = PROPORTIONS.shoulderOffset * 2;

  // People's faces sit at different heights above their shoulders. Stretch the space above the
  // shoulders so that a hand at the signer's chin, mouth or eyes is at the avatar's too.
  const eyeHeight = median(
    input.map((f) => {
      const [l, r, a, b] = [f.pose[11]!, f.pose[12]!, f.pose[POSE.eyes[0]]!, f.pose[POSE.eyes[1]]!];
      return ((l[1] + r[1]) / 2 - (a[1] + b[1]) / 2) / width;
    }),
  );
  const lift =
    eyeHeight > 0.2
      ? THREE.MathUtils.clamp(PROPORTIONS.eyesAbove / scale / eyeHeight, 0.75, 1.3)
      : 1;

  const midX = smoothNumbers(frames.map((f) => (f.pose[11]![0] + f.pose[12]![0]) / 2));
  // Close to the face, sideways distance counts from the face: signers often lean or turn.
  const faceX = smoothNumbers(
    frames.map((f) => (f.pose[POSE.eyes[0]]![0] + f.pose[POSE.eyes[1]]![0]) / 2),
  );
  const midY = smoothNumbers(frames.map((f) => (f.pose[11]![1] + f.pose[12]![1]) / 2));

  const rest = neutralPose();
  const tracks = new Map<string, THREE.Quaternion[]>();
  const handAngles: Record<Side, number[][]> = { left: [], right: [] };

  for (const side of SIDES) {
    const raised = raisedFrames(frames, side);
    // A hand that only flickers into view is resting, not signing.
    const active = raised.filter(Boolean).length >= Math.max(3, n * 0.15);
    const samples = active
      ? fillGaps(
          frames.map((f, i): HandSample | null => {
            const hand = f[side];
            if (!hand || !raised[i]) return null;
            const mid = v3(f.poseWorld[11]!).add(v3(f.poseWorld[12]!)).multiplyScalar(0.5);
            const wristWorld = v3(f.poseWorld[POSE.wrist[side]]!).sub(mid);
            const elbowImg = f.pose[POSE.elbow[side]]!;
            const elbowWorld = v3(f.poseWorld[POSE.elbow[side]]!).sub(mid);
            const place = (p: Point3) => {
              const up = -(p[1] - midY[i]!) / width;
              const near = THREE.MathUtils.smoothstep(up / Math.max(0.2, eyeHeight), 0.1, 0.7);
              const centre = THREE.MathUtils.lerp(midX[i]!, faceX[i]!, near);
              return [((p[0] - centre) * opts.aspect) / width, up > 0 ? up * lift : up] as const;
            };
            // Match the middle of the hand, so that touching hands and faces still touch even if the
            // signer's hands are larger than the avatar's.
            const shape = handShape(hand.world, side);
            const reach = new THREE.Vector3(...PROPORTIONS.knuckles);
            if (side === "right") reach.x *= -1;
            reach.applyQuaternion(shape.quat).divideScalar(scale);
            const [mx, my] = place(hand.image[9]!);
            const [x, y] = [mx - reach.x, my - reach.y];
            const [ex, ey] = place(elbowImg);
            return {
              x,
              y,
              z: THREE.MathUtils.clamp(wristWorld.z / 0.36, 0.25, 1.2),
              elbow: new THREE.Vector3(
                ex,
                ey,
                THREE.MathUtils.clamp(elbowWorld.z / 0.36, -0.4, 0.8),
              ),
              ...shape,
            };
          }),
        )
      : null;

    const names = [`${side}UpperArm`, `${side}LowerArm`, `${side}Hand`] as const;
    if (!samples) {
      for (const name of names)
        tracks.set(
          name,
          frames.map(() => rest.pose.get(name)!.clone()),
        );
      handAngles[side] = frames.map(() => [...rest.angles]);
      continue;
    }
    const xs = smoothNumbers(samples.map((s) => s.x));
    const ys = smoothNumbers(samples.map((s) => s.y));
    const zs = smoothNumbers(smoothNumbers(samples.map((s) => s.z)));
    const hq = smoothQuats(samples.map((s) => s.quat));
    const centre = new THREE.Vector3(0, shoulderPosition(side).y, 0);
    const elbow = (["x", "y", "z"] as const).map((k) =>
      smoothNumbers(smoothNumbers(samples.map((s) => s.elbow[k]))),
    );
    const arm = samples.map((_, i) => {
      // Arms hang from the turned upper body, so work in its frame.
      const back = new THREE.Quaternion().setFromAxisAngle(UP, -turn[i]!);
      const inBody = (x: number, y: number, z: number) =>
        new THREE.Vector3(x, y, z).multiplyScalar(scale).applyQuaternion(back).add(centre);
      return armPose(
        side,
        inBody(xs[i]!, ys[i]!, zs[i]!),
        inBody(elbow[0]![i]!, elbow[1]![i]!, elbow[2]![i]!),
        back.multiply(hq[i]!),
      );
    });
    for (const name of names)
      tracks.set(
        name,
        arm.map((a) => a.get(name)!),
      );
    const cols = samples[0]!.angles.map((_, j) => smoothNumbers(samples.map((s) => s.angles[j]!)));
    handAngles[side] = samples.map((_, i) => cols.map((c) => c[i]!));
  }

  // Head: turn, nod and tilt from ears and nose, relative to how the signer normally holds it.
  const headAt = (f: BodyFrame) => {
    const l = v3(f.poseWorld[POSE.ears.left]!);
    const r = v3(f.poseWorld[POSE.ears.right]!);
    const nose = v3(f.poseWorld[POSE.nose]!);
    const across = l.clone().sub(r).normalize();
    const fwd = nose.sub(l.add(r).multiplyScalar(0.5)).normalize();
    return [
      -Math.asin(THREE.MathUtils.clamp(fwd.y, -1, 1)),
      -Math.atan2(across.z, across.x),
      Math.asin(THREE.MathUtils.clamp(across.y, -1, 1)),
    ];
  };
  const head = frames.map(headAt);
  const before = [...input.slice(0, range[0]), ...input.slice(range[1] + 1)].map(headAt);
  const calm = before.length >= 6 ? before : head;
  const headAxes = [0, 1, 2].map((axis) => {
    const values = head.map((h) => h[axis]!);
    const often = median(calm.map((h) => h[axis]!));
    // Someone who looks aside for the whole recording means it; only a slight angle is habit.
    const usual = axis === 1 ? THREE.MathUtils.clamp(often, -0.1, 0.2) : often;
    const limit = axis === 1 ? 0.6 : 0.3;
    return smoothNumbers(
      smoothNumbers(values.map((v) => THREE.MathUtils.clamp(v - usual, -limit, limit))),
    );
  });
  tracks.set(
    "head",
    frames.map((_, i) =>
      new THREE.Quaternion().setFromEuler(
        new THREE.Euler(headAxes[0]![i]!, headAxes[1]![i]! - turn[i]!, headAxes[2]![i]!, "YXZ"),
      ),
    ),
  );

  // Resample to the pack's frame rate.
  const outN = Math.max(2, Math.round(((n - 1) * outFps) / opts.fps) + 1);
  const body = new Float32Array(outN * BODY_TRACKS.length * 4);
  const hands = new Float32Array(outN * HAND_ANGLES * 2);
  const outTurn = new Float32Array(outN);
  const expression = frames.some((f) => f.face)
    ? FACE_TRACKS.map((name) => smoothNumbers(frames.map((f) => f.face?.[name] ?? 0)))
    : null;
  const face = expression ? new Float32Array(outN * FACE_TRACKS.length) : undefined;
  for (let o = 0; o < outN; o++) {
    const x = (o / (outN - 1)) * (n - 1);
    const f0 = Math.floor(x);
    const f1 = Math.min(n - 1, f0 + 1);
    BODY_TRACKS.forEach((name, i) => {
      const t = tracks.get(name)!;
      t[f0]!.clone()
        .slerp(t[f1]!, x - f0)
        .toArray(body, (o * BODY_TRACKS.length + i) * 4);
    });
    outTurn[o] = turn[f0]! + (turn[f1]! - turn[f0]!) * (x - f0);
    expression?.forEach((values, i) => {
      face![o * FACE_TRACKS.length + i] = values[f0]! + (values[f1]! - values[f0]!) * (x - f0);
    });
    SIDES.forEach((side, si) => {
      for (let j = 0; j < HAND_ANGLES; j++) {
        const a = handAngles[side][f0]![j]!;
        const b = handAngles[side][f1]![j]!;
        hands[(o * 2 + si) * HAND_ANGLES + j] = a + (b - a) * (x - f0);
      }
    });
  }
  return { fps: outFps, frames: outN, body, hands, face, turn: outTurn };
}
