import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildTimeline, type SignScript, type SignToken } from "@signbridge/sign-core";
import {
  allBoneNames,
  ASL_CHARACTERS,
  createPlaceholderAvatar,
  decodeMotion,
  encodeMotion,
  FRAME_BYTES,
  FRAME_BYTES_V1,
  HUMANS,
  LexiconMotionGenerator,
  MotionLibrary,
  PROPORTIONS,
  renderPixelRatio,
  sampleMotion,
  TimelinePlayer,
  type MotionPackIndex,
} from "../src/index.js";

const data = new URL("../../../data/signs/", import.meta.url);
const psl = new MotionLibrary(
  JSON.parse(readFileSync(new URL("psl.index.json", data), "utf8")) as MotionPackIndex,
  new Uint8Array(readFileSync(new URL("psl.motion.bin", data))),
);
const HOSPITAL: SignToken = {
  type: "sign",
  gloss: "HOSPITAL",
  clip_id: "pk-hfad-1_hospital",
  duration_ms: 1400,
  confidence: 0.95,
};
const WATER: SignToken = { type: "sign", gloss: "WATER", source_word: "water", confidence: 0.95 };

const script: SignScript = {
  version: "1.0",
  sign_language: "PSL",
  source: { lang: "en", text: "Is the hospital in Swat?", t_start: 0, t_end: 6 },
  segments: [
    {
      id: "seg_001",
      tokens: [HOSPITAL, WATER, { type: "fingerspell", text: "SWAT", confidence: 1.0 }],
      nms: [{ track: "brows", action: "raise", from_token: 0, to_token: 2 }],
      sentence_type: "yes_no_question",
    },
  ],
};

function handAt(player: TimelinePlayer, t: number, side: "left" | "right" = "right") {
  const avatar = createPlaceholderAvatar();
  const state = player.applyAt(avatar.rig, avatar.face, buildTimeline(script), t);
  const pos = avatar.rig.bones.get(`${side}Hand`)!.getWorldPosition(new THREE.Vector3());
  avatar.dispose();
  return { state, pos };
}

describe("LexiconMotionGenerator", () => {
  const gen = new LexiconMotionGenerator(psl);

  it("plays the recording of a sign", () => {
    const clip = gen.clipFor(HOSPITAL, "PSL");
    expect(clip.source).toBe("recorded");
    expect(clip.clipId).toBe("pk-hfad-1_hospital");
  });

  it("spells a word without a recording instead of inventing a sign", () => {
    const clip = gen.clipFor(WATER, "PSL");
    expect(clip.clipId).toBe("psl:fs:WATER");
    const spelled = gen.clipFor({ type: "fingerspell", text: "WATER", confidence: 1 }, "PSL");
    expect([...clip.sample(0.5)].map(([, q]) => q.toArray())).toEqual(
      [...spelled.sample(0.5)].map(([, q]) => q.toArray()),
    );
  });

  it("rests when it has nothing to show", () => {
    expect(new LexiconMotionGenerator().clipFor(HOSPITAL, "PSL").source).toBe("none");
  });

  it("never uses one language's recordings for another", () => {
    expect(gen.clipFor({ type: "fingerspell", text: "A", confidence: 1 }, "ASL").source).toBe(
      "authored",
    );
  });

  it("can spell every letter and digit, and Urdu names in PSL", () => {
    expect(ASL_CHARACTERS.join("")).toHaveLength(36);
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنوہھیے") {
      const id = psl.index.letters[ch] ?? psl.index.numbers[ch];
      expect(id && psl.has(id), ch).toBeTruthy();
    }
  });
});

describe("TimelinePlayer", () => {
  it("signs, spells, applies grammar cues and comes to rest", () => {
    const player = new TimelinePlayer(new LexiconMotionGenerator(psl));
    player.loadScripts([script]);
    const tl = buildTimeline(script);
    const mid = (i: number) => (tl.entries[i]!.tStart + tl.entries[i]!.tEnd) / 2;

    const sign = handAt(player, mid(0));
    expect(sign.state.source).toBe("recorded");
    expect(sign.state.activeNms).toHaveLength(1);
    const spell = handAt(player, mid(2));
    expect(spell.state.entry?.token.type).toBe("fingerspell");
    expect(sign.pos.distanceTo(spell.pos)).toBeGreaterThan(0.05);
    expect(handAt(player, 99).state.entry).toBeUndefined();
  });

  it("starts and ends a phrase with the arms down", () => {
    const player = new TimelinePlayer(new LexiconMotionGenerator(psl));
    const end = buildTimeline(script).entries.at(-1)!.tEnd;
    const start = handAt(player, 0).pos.y;
    expect(handAt(player, end - 0.001).pos.y).toBeCloseTo(start, 1);
    expect(handAt(player, 0.8).pos.y).toBeGreaterThan(start + 0.1);
  });
});

describe("realistic signers", () => {
  /** Skeleton of the model file, read without pictures or WebGL. */
  const bones = (name: string) => {
    const bytes = readFileSync(new URL(`../../../data/avatar/${name}.glb`, import.meta.url));
    const size = bytes.readUInt32LE(12);
    const file = JSON.parse(bytes.toString("utf8", 20, 20 + size)) as {
      asset: { copyright: string };
      nodes: { name: string; translation?: [number, number, number] }[];
      meshes: { name: string; extras?: { targetNames: string[] } }[];
    };
    return { file, at: new Map(file.nodes.map((n) => [n.name, n.translation])) };
  };

  it.each(HUMANS)("%s has the avatar's bones, arm lengths and face shapes", (name) => {
    const { file, at } = bones(name);
    expect(file.asset.copyright).toContain("CC0");
    for (const bone of allBoneNames()) expect(at.has(bone), bone).toBe(true);
    // Signs are fitted to these lengths; a model that differs would put hands in the wrong place.
    expect(at.get("leftLowerArm")![0]).toBeCloseTo(PROPORTIONS.upperArm, 3);
    expect(at.get("leftHand")![0]).toBeCloseTo(PROPORTIONS.lowerArm, 3);
    expect(file.meshes.find((m) => m.name === "skin")!.extras!.targetNames).toContain("browUp");
  });

  it("is never drawn below 720 lines", () => {
    expect(240 * renderPixelRatio(240, 1)).toBe(720);
    expect(400 * renderPixelRatio(400, 1)).toBe(720);
    expect(renderPixelRatio(900, 1)).toBe(1);
    expect(renderPixelRatio(900, 3)).toBe(2);
  });
});

describe("motion pack", () => {
  it("keeps the recordings' own 25 frames per second, with faces", () => {
    expect(psl.index.fps).toBe(25);
    const faces = Object.keys(psl.index.clips).filter((id) => psl.get(id)!.face!.some((v) => v));
    expect(faces.length).toBeGreaterThan(700);
  });

  it("still reads signs saved before faces were recorded", () => {
    const m = psl.get("pk-hfad-1_help")!;
    const now = encodeMotion(m);
    const old = new Uint8Array(m.frames * FRAME_BYTES_V1);
    for (let f = 0; f < m.frames; f++)
      old.set(now.subarray(f * FRAME_BYTES, f * FRAME_BYTES + FRAME_BYTES_V1), f * FRAME_BYTES_V1);
    const again = decodeMotion(old, 15, FRAME_BYTES_V1);
    expect(again.frames).toBe(m.frames);
    expect(again.face).toBeUndefined();
    expect(again.hands).toEqual(decodeMotion(now, 15).hands);
  });

  it("round-trips through the binary format", () => {
    const m = psl.get("pk-hfad-1_help")!;
    const again = decodeMotion(encodeMotion(m), m.fps);
    expect(again.frames).toBe(m.frames);
    m.body.forEach((v, i) => expect(Math.abs(v - again.body[i]!)).toBeLessThan(1e-4));
  });

  it("holds usable motion for every sign", () => {
    for (const id of Object.keys(psl.index.clips)) {
      const m = psl.get(id)!;
      expect(m.frames, id).toBeGreaterThan(1);
      for (const [bone, q] of sampleMotion(m, 0.5)) {
        expect(q.length(), `${id} ${bone}`).toBeCloseTo(1, 3);
      }
    }
  });
});
