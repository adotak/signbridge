/**
 * Placeholder procedural avatar mesh built on the humanoid rig.
 *
 * STUB: this is NOT a production avatar. It's a legible, low-poly stand-in (capsule limbs,
 * clearly separated finger segments, simple face with brows/mouth) used until an open-licensed
 * VRM model with ARKit-52 blendshapes is integrated (see docs/STUBS.md and ADR-0004).
 */
import * as THREE from "three";
import { buildRig, FINGERS, fingerBoneNames, PROPORTIONS, type HumanoidRig } from "./rig.js";

export interface AvatarAppearance {
  skinTone: string;
  outfit: string;
  /** Outline hands with a contrasting colour (Section 7.5 "hands highlight"). */
  highlightHands: boolean;
}

export const SKIN_TONES = {
  light: "#f1c9a5",
  medium: "#c68c5c",
  tan: "#a86b3c",
  brown: "#7a4a26",
  dark: "#4b2e1a",
} as const;

export const DEFAULT_APPEARANCE: AvatarAppearance = {
  skinTone: SKIN_TONES.medium,
  // Sleeves must contrast with skin (Section 7.5).
  outfit: "#1f3a93",
  highlightHands: false,
};

export interface FaceControls {
  /** -1 (furrow) .. 0 .. 1 (raise). Drives the "brows" NMS track. */
  setBrows(value: number): void;
  /** 0 closed .. 1 open. */
  setMouthOpen(value: number): void;
}

export interface PlaceholderAvatar {
  rig: HumanoidRig;
  object: THREE.Object3D;
  face: FaceControls;
  setAppearance(a: Partial<AvatarAppearance>): void;
  dispose(): void;
  triangleCount: number;
}

function limb(length: number, radius: number, mat: THREE.Material, axis: "x" | "y", dir = 1) {
  const geom = new THREE.CapsuleGeometry(radius, Math.max(0.001, length - radius * 2), 4, 8);
  const mesh = new THREE.Mesh(geom, mat);
  if (axis === "x") {
    mesh.rotation.z = Math.PI / 2;
    mesh.position.x = (dir * length) / 2;
  } else {
    mesh.position.y = length / 2;
  }
  return mesh;
}

export function createPlaceholderAvatar(
  appearance: AvatarAppearance = DEFAULT_APPEARANCE,
): PlaceholderAvatar {
  const rig = buildRig();
  const P = PROPORTIONS;
  const skin = new THREE.MeshStandardMaterial({ color: appearance.skinTone, roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: appearance.outfit, roughness: 0.9 });
  const handOutline = new THREE.MeshBasicMaterial({
    color: "#ffd400",
    side: THREE.BackSide,
    visible: appearance.highlightHands,
  });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1b1b" });
  const b = (n: string) => {
    const bone = rig.bones.get(n);
    if (!bone) throw new Error(`missing bone ${n}`);
    return bone;
  };

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.18), cloth);
  torso.position.y = 0.2;
  b("spine").add(torso);
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.17), cloth);
  pelvis.position.y = 0.0;
  b("hips").add(pelvis);
  b("neck").add(limb(P.neck, 0.045, skin, "y"));

  // Head + face
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 20, 16), skin);
  headMesh.scale.set(0.9, 1.1, 0.95);
  headMesh.position.y = 0.06;
  b("head").add(headMesh);
  const eyeGeom = new THREE.SphereGeometry(0.012, 8, 8);
  const browGeom = new THREE.BoxGeometry(0.04, 0.008, 0.01);
  const brows: THREE.Mesh[] = [];
  for (const x of [-0.035, 0.035]) {
    const eye = new THREE.Mesh(eyeGeom, dark);
    eye.position.set(x, 0.08, 0.088);
    b("head").add(eye);
    const brow = new THREE.Mesh(browGeom, dark);
    brow.position.set(x, 0.11, 0.09);
    b("head").add(brow);
    brows.push(brow);
  }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.008, 0.01), dark);
  mouth.position.set(0, 0.02, 0.092);
  b("head").add(mouth);

  // Arms (sleeves) + hands (skin)
  for (const side of ["left", "right"] as const) {
    const dir = side === "left" ? 1 : -1;
    b(`${side}UpperArm`).add(limb(P.upperArm, 0.045, cloth, "x", dir));
    b(`${side}LowerArm`).add(limb(P.lowerArm, 0.038, cloth, "x", dir));
    const palm = new THREE.Mesh(new THREE.BoxGeometry(P.palm, 0.022, 0.075), skin);
    palm.position.x = (dir * P.palm) / 2;
    b(`${side}Hand`).add(palm);
    const palmOutline = new THREE.Mesh(palm.geometry, handOutline);
    palmOutline.scale.setScalar(1.15);
    palm.add(palmOutline);
    for (const finger of FINGERS) {
      fingerBoneNames(side, finger).forEach((name, si) => {
        const len = finger === "Thumb" && si === 0 ? 0.03 : P.fingerSegment[si]!;
        const seg = limb(len, 0.0085, skin, "x", dir);
        b(name).add(seg);
        const outline = new THREE.Mesh(seg.geometry, handOutline);
        outline.scale.setScalar(1.25);
        seg.add(outline);
      });
    }
  }

  rig.root.updateMatrixWorld(true);
  let triangles = 0;
  rig.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material !== handOutline) {
      const g = m.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position!.count) / 3;
    }
  });

  const face: FaceControls = {
    setBrows(v) {
      const c = THREE.MathUtils.clamp(v, -1, 1);
      brows.forEach((brow, i) => {
        brow.position.y = 0.11 + c * 0.012;
        // furrow: tilt inner ends down
        brow.rotation.z = c < 0 ? (i === 0 ? 1 : -1) * c * -0.35 : 0;
      });
    },
    setMouthOpen(v) {
      mouth.scale.y = 1 + THREE.MathUtils.clamp(v, 0, 1) * 3;
    },
  };

  return {
    rig,
    object: rig.root,
    face,
    triangleCount: Math.round(triangles),
    setAppearance(a) {
      if (a.skinTone) skin.color.set(a.skinTone);
      if (a.outfit) cloth.color.set(a.outfit);
      if (a.highlightHands !== undefined) handOutline.visible = a.highlightHands;
    },
    dispose() {
      rig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      [skin, cloth, handOutline, dark].forEach((m) => m.dispose());
    },
  };
}
