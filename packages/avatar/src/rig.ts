/**
 * Humanoid rig definition.
 *
 * Bone names follow the VRM 1.0 humanoid spec so that motion clips authored against this rig can
 * be played on a real VRM avatar later without renaming. Each hand has 15 finger bones
 * (3 per finger), as required by Section 7.5.
 */
import * as THREE from "three";
import { FINGERS, fingerBoneNames, type Finger, type Side } from "./bones.js";
import { handPose } from "./motion.js";

export * from "./bones.js";

export const BODY_BONES = [
  "hips",
  "spine",
  "chest",
  "upperChest",
  "neck",
  "head",
  "leftShoulder",
  "leftUpperArm",
  "leftLowerArm",
  "leftHand",
  "rightShoulder",
  "rightUpperArm",
  "rightLowerArm",
  "rightHand",
] as const;

export function allBoneNames(): string[] {
  const names: string[] = [...BODY_BONES];
  for (const side of ["left", "right"] as const) {
    for (const f of FINGERS) names.push(...fingerBoneNames(side, f));
  }
  return names;
}

export interface HumanoidRig {
  root: THREE.Object3D;
  bones: Map<string, THREE.Bone>;
  /** Rest (T-pose) local rotations, used to reset/blend poses. */
  restPose: Map<string, THREE.Quaternion>;
}

/** Proportions in metres. The face sits where recorded signs expect it relative to the shoulders. */
export const PROPORTIONS = {
  hipsHeight: 1.0,
  spine: 0.12,
  chest: 0.12,
  upperChest: 0.12,
  neck: 0.13,
  head: 0.12,
  // Shared by every avatar: recorded signs are fitted to these (see data/avatar/build_human.py).
  shoulderOffset: 0.1872,
  upperArm: 0.2529,
  lowerArm: 0.2655,
  /** Eyes above the line between the shoulder joints. */
  eyesAbove: 0.242,
  /** Middle knuckle from the wrist of a flat left hand, plus some finger: the hand's middle. */
  knuckles: [0.1125, 0, 0.009] as const,
  palm: 0.088,
  /** Knuckle position relative to the wrist (forward, thumb side) and the three segment lengths. */
  fingers: {
    Thumb: { base: [0.022, 0.026], segments: [0.042, 0.032, 0.027] },
    Index: { base: [0.088, 0.027], segments: [0.042, 0.026, 0.022] },
    Middle: { base: [0.09, 0.009], segments: [0.046, 0.029, 0.023] },
    Ring: { base: [0.086, -0.009], segments: [0.042, 0.027, 0.022] },
    Little: { base: [0.079, -0.026], segments: [0.033, 0.02, 0.019] },
  } as Record<
    Finger,
    { base: readonly [number, number]; segments: readonly [number, number, number] }
  >,
};

/**
 * Builds the bone hierarchy in T-pose (arms along ±X, palms down, fingers extended).
 * Pure scene-graph code (no WebGL) so it can be unit-tested in Node.
 */
export function buildRig(): HumanoidRig {
  const P = PROPORTIONS;
  const bones = new Map<string, THREE.Bone>();
  const mk = (name: string, parent: THREE.Object3D | null, pos: [number, number, number]) => {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(...pos);
    parent?.add(b);
    bones.set(name, b);
    return b;
  };

  const hips = mk("hips", null, [0, P.hipsHeight, 0]);
  const spine = mk("spine", hips, [0, P.spine, 0]);
  const chest = mk("chest", spine, [0, P.chest, 0]);
  const upperChest = mk("upperChest", chest, [0, P.upperChest, 0]);
  const neck = mk("neck", upperChest, [0, P.neck, 0]);
  mk("head", neck, [0, P.head * 0.66, 0]);

  for (const side of ["left", "right"] as const) {
    // VRM convention: avatar faces +Z, so its left side is +X.
    const dir = side === "left" ? 1 : -1;
    const shoulder = mk(`${side}Shoulder`, upperChest, [dir * 0.04, P.neck * 0.6, 0]);
    const upper = mk(`${side}UpperArm`, shoulder, [dir * (P.shoulderOffset - 0.04), 0, 0]);
    const lower = mk(`${side}LowerArm`, upper, [dir * P.upperArm, 0, 0]);
    const hand = mk(`${side}Hand`, lower, [dir * P.lowerArm, 0, 0]);
    for (const finger of FINGERS) {
      const { base, segments } = P.fingers[finger];
      let parent: THREE.Object3D = hand;
      fingerBoneNames(side, finger).forEach((name, si) => {
        const pos: [number, number, number] =
          si === 0
            ? [dir * base[0], finger === "Thumb" ? -0.008 : 0, base[1]]
            : [dir * segments[si - 1]!, 0, 0];
        parent = mk(name, parent, pos);
      });
    }
  }

  const restPose = new Map<string, THREE.Quaternion>();
  bones.forEach((b, n) => restPose.set(n, b.quaternion.clone()));
  const root = new THREE.Group();
  root.name = "SignBridgeAvatarRoot";
  root.add(hips);
  root.updateMatrixWorld(true);
  return { root, bones, restPose };
}

export function resetToRestPose(rig: HumanoidRig): void {
  rig.restPose.forEach((q, name) => rig.bones.get(name)?.quaternion.copy(q));
  rig.root.updateMatrixWorld(true);
}

/** Rest-pose position of the shoulder joint in avatar space. */
export function shoulderPosition(side: Side): THREE.Vector3 {
  const P = PROPORTIONS;
  return new THREE.Vector3(
    (side === "left" ? 1 : -1) * P.shoulderOffset,
    P.hipsHeight + P.spine + P.chest + P.upperChest + P.neck * 0.6,
    0,
  );
}

/** Slightly curled fingers of a hand at rest (see `motion.ts` for the 22-angle layout). */
const RELAXED_HAND = [
  18, 3, 22, 12, 22, 0, 26, 14, 26, -2, 28, 14, 28, -5, 28, 14, 32, -18, -14, 0, -12, 0,
];

/** Arms relaxed at the sides: the pose before, after and between signs. */
export function neutralPose(): { pose: Map<string, THREE.Quaternion>; angles: number[] } {
  const pose = new Map<string, THREE.Quaternion>();
  const rad = THREE.MathUtils.degToRad;
  for (const side of ["left", "right"] as const) {
    const dir = side === "left" ? 1 : -1;
    const q = (x: number, y: number, z: number) =>
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(x), rad(y), rad(z), "ZYX"));
    pose.set(`${side}UpperArm`, q(0, 0, -dir * 78));
    pose.set(`${side}LowerArm`, q(0, -dir * 28, 0));
    pose.set(`${side}Hand`, q(0, 0, 0));
  }
  return { pose, angles: [...RELAXED_HAND] };
}

export function applyNeutralPose(rig: HumanoidRig): void {
  resetToRestPose(rig);
  const { pose, angles } = neutralPose();
  handPose(angles, 0, "left", pose);
  handPose(angles, 0, "right", pose);
  pose.forEach((q, name) => rig.bones.get(name)?.quaternion.copy(q));
  rig.root.updateMatrixWorld(true);
}
