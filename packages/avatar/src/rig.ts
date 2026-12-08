/**
 * Humanoid rig definition.
 *
 * Bone names follow the VRM 1.0 humanoid spec so that motion clips authored against this rig can
 * be played on a real VRM avatar later without renaming. Each hand has 15 finger bones
 * (3 per finger), as required by Section 7.5.
 */
import * as THREE from "three";

export const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Little"] as const;
export type Finger = (typeof FINGERS)[number];
export type Side = "left" | "right";

/** VRM 1.0 finger segment names. Thumb uses Metacarpal/Proximal/Distal, others Proximal/Intermediate/Distal. */
export function fingerSegments(finger: Finger): readonly [string, string, string] {
  return finger === "Thumb"
    ? (["Metacarpal", "Proximal", "Distal"] as const)
    : (["Proximal", "Intermediate", "Distal"] as const);
}

export function fingerBoneNames(side: Side, finger: Finger): string[] {
  return fingerSegments(finger).map((seg) => `${side}${finger}${seg}`);
}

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

/** Proportions in metres for the procedural placeholder avatar. */
export const PROPORTIONS = {
  hipsHeight: 1.0,
  spine: 0.12,
  chest: 0.12,
  upperChest: 0.12,
  neck: 0.1,
  head: 0.12,
  shoulderOffset: 0.18,
  upperArm: 0.28,
  lowerArm: 0.25,
  palm: 0.08,
  fingerSegment: [0.035, 0.025, 0.02] as const,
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
  mk("head", neck, [0, P.head * 0.5, 0]);

  for (const side of ["left", "right"] as const) {
    // VRM convention: avatar faces +Z, so its left side is +X.
    const dir = side === "left" ? 1 : -1;
    const shoulder = mk(`${side}Shoulder`, upperChest, [dir * 0.04, P.neck * 0.6, 0]);
    const upper = mk(`${side}UpperArm`, shoulder, [dir * (P.shoulderOffset - 0.04), 0, 0]);
    const lower = mk(`${side}LowerArm`, upper, [dir * P.upperArm, 0, 0]);
    const hand = mk(`${side}Hand`, lower, [dir * P.lowerArm, 0, 0]);
    FINGERS.forEach((finger, fi) => {
      const names = fingerBoneNames(side, finger);
      const isThumb = finger === "Thumb";
      // Spread fingers across the palm width (Z axis); thumb sits forward and closer to the wrist.
      const z = isThumb ? 0.035 : 0.022 - (fi - 1) * 0.0147;
      const baseX = isThumb ? 0.02 : P.palm;
      let parent: THREE.Object3D = hand;
      names.forEach((name, si) => {
        const len = si === 0 ? 0 : P.fingerSegment[si - 1]!;
        const pos: [number, number, number] =
          si === 0 ? [dir * baseX, isThumb ? -0.01 : 0, z] : [dir * len, 0, 0];
        parent = mk(name, parent, pos);
      });
    });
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

/** A relaxed "neutral signing" pose: arms down, elbows slightly bent, hands near waist. */
export function applyNeutralPose(rig: HumanoidRig): void {
  resetToRestPose(rig);
  for (const side of ["left", "right"] as const) {
    const dir = side === "left" ? 1 : -1;
    rig.bones.get(`${side}UpperArm`)?.rotateZ(-dir * THREE.MathUtils.degToRad(70));
    const lower = rig.bones.get(`${side}LowerArm`);
    lower?.rotateY(dir * THREE.MathUtils.degToRad(-60));
  }
  rig.root.updateMatrixWorld(true);
}
