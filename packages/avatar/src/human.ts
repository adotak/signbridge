/**
 * Realistic signers, built from MakeHuman's CC0 data by `data/avatar/build_human.py`.
 *
 * Their skeleton has the same bones and arm lengths as the procedural avatar, so every recorded
 * sign plays on them unchanged.
 */
import * as THREE from "three";
import {
  GLTFLoader,
  type GLTFLoaderPlugin,
  type GLTFParser,
} from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Avatar, AvatarAppearance } from "./avatar.js";
import { allBoneNames, type HumanoidRig } from "./rig.js";

export const HUMANS = ["bilal", "ayesha"] as const;
export type HumanName = (typeof HUMANS)[number];

/** Average colour of the skin textures; a chosen skin tone is applied relative to it. */
const BASE_SKIN = new THREE.Color("#dfae8c");

/** Bone-less nodes that only exist to spread forearm roll along the skin. */
export const TWIST_BONES = { left: "leftLowerArmTwist", right: "rightLowerArmTwist" } as const;

/**
 * Decodes the pictures inside the file directly. The stock loader goes through `blob:` addresses,
 * which the app's strict content security policy (and many sites the extension runs on) forbid.
 */
function embeddedTextures(parser: GLTFParser): GLTFLoaderPlugin {
  return {
    name: "EXT_texture_webp", // replaces the stock handler
    async loadTexture(index: number) {
      const { textures, images } = parser.json as {
        textures: { extensions: { EXT_texture_webp: { source: number } } }[];
        images: { bufferView: number; mimeType: string }[];
      };
      const image = images[textures[index]!.extensions.EXT_texture_webp.source]!;
      const bytes = (await parser.getDependency("bufferView", image.bufferView)) as ArrayBuffer;
      const bitmap = await createImageBitmap(new Blob([bytes], { type: image.mimeType }), {
        premultiplyAlpha: "none",
        colorSpaceConversion: "none",
      });
      const texture = new THREE.Texture(bitmap as unknown as HTMLImageElement);
      texture.flipY = false;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      return texture;
    },
  };
}

export async function loadHuman(url: string): Promise<Avatar> {
  const loader = new GLTFLoader();
  loader.register(embeddedTextures);
  const gltf = await loader.loadAsync(url);
  return createHuman(gltf.scene);
}

export function createHuman(scene: THREE.Object3D): Avatar {
  const bones = new Map<string, THREE.Bone>();
  const meshes: THREE.SkinnedMesh[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  const missing = allBoneNames().filter((n) => !bones.has(n));
  if (missing.length) throw new Error(`Avatar file lacks bones: ${missing.join(", ")}`);
  const restPose = new Map([...bones].map(([n, b]) => [n, b.quaternion.clone()]));
  const rig: HumanoidRig = { root: scene, bones, restPose };

  const material = (name: string) =>
    meshes.map((m) => m.material as THREE.MeshStandardMaterial).find((m) => m.name === name);
  for (const mesh of meshes) {
    mesh.frustumCulled = false; // bounds are from the rest pose, not the signing pose
    const m = mesh.material as THREE.MeshStandardMaterial;
    if (m.name === "hair") m.alphaToCoverage = true;
    if (m.name === "brows" || m.name === "lashes") {
      m.depthWrite = false;
      mesh.renderOrder = 1;
    }
    m.envMapIntensity = m.name === "skin" ? 0.75 : m.name === "eyes" ? 0.12 : 0.6;
  }

  const shapes: Record<string, number> = {};
  const apply = () => {
    for (const mesh of meshes) {
      const index = mesh.morphTargetDictionary;
      if (!index || !mesh.morphTargetInfluences) continue;
      for (const [name, value] of Object.entries(shapes)) {
        const i = index[name];
        if (i !== undefined) mesh.morphTargetInfluences[i] = value;
      }
    }
  };
  const set = (values: Record<string, number>) => {
    Object.assign(shapes, values);
    apply();
  };
  const clamp = THREE.MathUtils.clamp;

  // Yellow rim around the hands, for people who find handshapes hard to see.
  const outline = new THREE.MeshBasicMaterial({ color: "#ffd400", side: THREE.BackSide });
  outline.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\ntransformed += normal * 0.0032;",
    );
  };
  const skinMesh = meshes.find((m) => (m.material as THREE.Material).name === "skin");
  let rim: THREE.SkinnedMesh | undefined;
  const showRim = (on: boolean) => {
    if (on && !rim && skinMesh) {
      rim = new THREE.SkinnedMesh(handsOnly(skinMesh), outline);
      rim.bind(skinMesh.skeleton, skinMesh.bindMatrix);
      rim.frustumCulled = false;
      skinMesh.parent!.add(rim);
    }
    if (rim) rim.visible = on;
  };

  return {
    rig,
    object: scene,
    face: {
      setBrows(v) {
        set({
          // Raised brows mark a question, so they go a little past a natural amount.
          browUp: 0.18 + clamp(v, 0, 1) * 1.4,
          browInnerUp: 0.3 + clamp(v, 0, 1) * 1.1,
          browDown: clamp(-v, 0, 1),
          eyeWide: clamp(v - 0.4, 0, 1) * 0.6,
          noseWrinkle: clamp(-v - 0.5, 0, 1) * 0.3,
        });
      },
      setMouthOpen(v) {
        set({ mouthOpen: clamp(v, 0, 1) * 0.65, mouthPart: clamp(v * 2, 0, 0.5) });
      },
      setMouth(smile, pucker) {
        set({
          smile: clamp(smile + 0.12, 0, 1), // at rest the model looks stern
          frown: clamp(-smile, 0, 1),
          pucker: clamp(pucker, 0, 1),
        });
      },
      setBlink(v) {
        set({ blink: clamp(v, 0, 1) });
      },
    },
    setAppearance(a: Partial<AvatarAppearance>) {
      const skin = material("skin");
      if (a.skinTone && skin) {
        const c = new THREE.Color(a.skinTone);
        skin.color.setRGB(c.r / BASE_SKIN.r, c.g / BASE_SKIN.g, c.b / BASE_SKIN.b);
      }
      if (a.highlightHands !== undefined) showRim(a.highlightHands);
    },
    dispose() {
      for (const mesh of [...meshes, ...(rim ? [rim] : [])]) {
        mesh.geometry.dispose();
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.normalMap?.dispose();
        m.dispose();
      }
    },
  };
}

/** The part of the skin that moves with the hands. */
function handsOnly(mesh: THREE.SkinnedMesh): THREE.BufferGeometry {
  const g = mesh.geometry.clone();
  g.morphAttributes = {};
  const hand = new Set(
    mesh.skeleton.bones.flatMap((b, i) =>
      /Hand$|Thumb|Index|Middle|Ring|Little/.test(b.name) ? [i] : [],
    ),
  );
  const joints = g.attributes.skinIndex!;
  const index = g.index!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const tri = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (tri.every((v) => hand.has(joints.getX(v)))) kept.push(...tri);
  }
  g.setIndex(kept);
  return g;
}
