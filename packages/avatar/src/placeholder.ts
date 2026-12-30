/**
 * Procedural avatar mesh built on the humanoid rig: plain rounded shapes, with the hands and face
 * kept clear because they carry the meaning.
 *
 * STUB: brows and mouth only move for grammar cues. A VRM model with ARKit-52 blendshapes would
 * allow full facial expression (see docs/STUBS.md and ADR-0004).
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
  outfit: "#1d5c63",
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

/** Rounded bone from the joint to `length` along X, thinner toward the far end. */
function limb(length: number, r0: number, r1: number, mat: THREE.Material, dir: number, seg = 12) {
  const profile: THREE.Vector2[] = [];
  const cap = 5;
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    profile.push(new THREE.Vector2(Math.max(1e-4, r0 * Math.sin(a)), -r0 * Math.cos(a)));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (Math.PI / 2);
    profile.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(a)), length + r1 * Math.sin(a)));
  }
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, seg), mat);
  mesh.rotation.z = (-dir * Math.PI) / 2;
  return mesh;
}

/** Torso outline from hips to collar as (height, half-width, half-depth). */
const TORSO: readonly (readonly [number, number, number])[] = [
  [-0.2, 0.0, 0.0],
  [-0.2, 0.155, 0.1],
  [-0.05, 0.145, 0.098],
  [0.08, 0.148, 0.1],
  [0.2, 0.17, 0.108],
  [0.28, 0.19, 0.105],
  [0.33, 0.19, 0.094],
  [0.36, 0.16, 0.08],
  [0.38, 0.105, 0.068],
  [0.398, 0.058, 0.057],
  [0.4, 0.0, 0.0],
];

function torsoGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(TORSO.map(([y, w, d]) => new THREE.Vector3(w, y, d)));
  const rings = 40;
  const around = 32;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const p = curve.getPoint(i / rings);
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      pos.push(Math.max(0, p.x) * Math.sin(a), p.y, Math.max(0, p.z) * Math.cos(a));
      if (i < rings && j < around) {
        const k = i * (around + 1) + j;
        idx.push(k, k + 1, k + around + 1, k + 1, k + around + 2, k + around + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** An egg-shaped head that narrows toward the chin. */
function headGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.1, 40, 30);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.1;
    const taper = y < 0 ? 1 - 0.24 * y * y : 1;
    p.setXYZ(
      i,
      p.getX(i) * 0.84 * taper,
      p.getY(i) * 1.14,
      p.getZ(i) * 0.93 * (1 - 0.08 * (y < 0 ? y * y : 0)),
    );
  }
  g.computeVertexNormals();
  return g;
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
  const dark = new THREE.MeshStandardMaterial({
    color: "#241c1a",
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const white = new THREE.MeshStandardMaterial({ color: "#fbfaf7", roughness: 0.4 });
  const lips = new THREE.MeshStandardMaterial({ color: "#8e4a44", roughness: 0.7 });
  const b = (n: string) => {
    const bone = rig.bones.get(n);
    if (!bone) throw new Error(`missing bone ${n}`);
    return bone;
  };

  const add = (
    parent: string,
    geom: THREE.BufferGeometry,
    mat: THREE.Material,
    at: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(...at);
    mesh.scale.set(...scale);
    b(parent).add(mesh);
    return mesh;
  };
  const ball = (r: number, detail = 16) => new THREE.SphereGeometry(r, detail, detail);

  add("spine", torsoGeometry(), cloth, [0, 0, 0]);
  add("neck", new THREE.CylinderGeometry(0.044, 0.05, 0.17, 24), skin, [0, 0.02, 0]);

  // Head + face
  const HEAD_Y = 0.105;
  add("head", headGeometry(), skin, [0, HEAD_Y, 0]);
  const hair = new THREE.SphereGeometry(0.1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const hairMesh = add("head", hair, dark, [0, HEAD_Y + 0.018, -0.014], [0.9, 1.08, 0.99]);
  hairMesh.rotation.x = -0.5;
  const brows: THREE.Mesh[] = [];
  const browGeom = new THREE.TorusGeometry(0.034, 0.0034, 8, 14, 0.8).rotateZ(Math.PI / 2 - 0.4);
  const EYE_Y = HEAD_Y + 0.006;
  const BROW_Y = EYE_Y - 0.008;
  for (const x of [-0.031, 0.031]) {
    add("head", ball(0.0125, 18), white, [x, EYE_Y, 0.0805], [1.15, 0.62, 0.5]);
    add("head", ball(0.0066, 14), dark, [x, EYE_Y, 0.0862], [1, 1.05, 0.4]);
    // Upper lid, so the eyes look relaxed instead of staring.
    add("head", ball(0.0132, 18), skin, [x, EYE_Y + 0.0062, 0.0802], [1.16, 0.5, 0.56]);
    brows.push(add("head", browGeom, dark, [x, BROW_Y, 0.0885]));
    add(
      "head",
      ball(0.02, 14),
      skin,
      [Math.sign(x) * 0.083, HEAD_Y - 0.004, -0.004],
      [0.4, 1, 0.7],
    );
  }
  add("head", ball(0.011, 16), skin, [0, HEAD_Y - 0.022, 0.0905], [0.95, 1.05, 1]);
  add("head", ball(0.0085, 14), skin, [0, HEAD_Y - 0.006, 0.089], [0.7, 2.0, 0.8]);
  // A gentle smile: the lower arc of a ring.
  const mouth = add(
    "head",
    new THREE.TorusGeometry(0.034, 0.0034, 8, 18, 0.95).rotateZ(-Math.PI / 2 - 0.475),
    lips,
    [0, HEAD_Y - 0.02, 0.078],
  );

  // Arms (sleeves) + hands (skin)
  const outlineOf = (mesh: THREE.Mesh, grow: number) => {
    const o = new THREE.Mesh(mesh.geometry, handOutline);
    o.scale.setScalar(grow);
    mesh.add(o);
  };
  for (const side of ["left", "right"] as const) {
    const dir = side === "left" ? 1 : -1;
    b(`${side}UpperArm`).add(limb(P.upperArm, 0.05, 0.041, cloth, dir, 20));
    b(`${side}LowerArm`).add(limb(P.lowerArm * 0.86, 0.042, 0.034, cloth, dir, 20));
    b(`${side}LowerArm`).add(limb(P.lowerArm, 0.026, 0.023, skin, dir, 16));
    // Palm: a flattened rounded block, plus the ball of the thumb.
    const palm = add(
      `${side}Hand`,
      new THREE.CapsuleGeometry(0.034, 0.03, 8, 16).rotateZ(Math.PI / 2),
      skin,
      [dir * 0.047, 0, 0],
      [1, 0.36, 1.14],
    );
    outlineOf(palm, 1.12);
    add(`${side}Hand`, ball(0.02, 12), skin, [dir * 0.03, -0.007, 0.022], [1.35, 0.7, 0.9]);
    for (const finger of FINGERS) {
      const thick = finger === "Thumb" ? 0.0112 : finger === "Little" ? 0.0082 : 0.0096;
      fingerBoneNames(side, finger).forEach((name, si) => {
        const len = P.fingers[finger].segments[si]!;
        const seg = limb(len, thick * (1 - si * 0.08), thick * (0.92 - si * 0.08), skin, dir, 10);
        b(name).add(seg);
        outlineOf(seg, 1.22);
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
        brow.position.y = BROW_Y + c * 0.011;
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
      [skin, cloth, handOutline, dark, white, lips].forEach((m) => m.dispose());
    },
  };
}
