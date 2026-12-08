import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { buildTimeline, type SignScript } from "@signbridge/sign-core";
import { createPlaceholderAvatar, LexiconMotionGenerator, TimelinePlayer } from "../src/index.js";

const script: SignScript = {
  version: "1.0",
  sign_language: "PSL",
  source: { lang: "en", text: "Are you coming to Peshawar tomorrow?", t_start: 0, t_end: 3.0 },
  segments: [
    {
      id: "seg_001",
      tokens: [
        { type: "sign", gloss: "TOMORROW", sign_id: "psl_00086", confidence: 0.95 },
        { type: "sign", gloss: "YOU", sign_id: "psl_00045", confidence: 0.95 },
        { type: "fingerspell", text: "PESHAWAR", confidence: 1.0 },
      ],
      nms: [{ track: "brows", action: "raise", from_token: 0, to_token: 2 }],
      sentence_type: "yes_no_question",
    },
  ],
};

describe("LexiconMotionGenerator & TimelinePlayer", () => {
  it("generates deterministic clips for signs, fingerspelling and numbers", () => {
    const gen = new LexiconMotionGenerator();
    const c1 = gen.clipFor({ type: "sign", gloss: "CLASS", confidence: 0.9 }, "PSL");
    const c2 = gen.clipFor({ type: "sign", gloss: "CLASS", confidence: 0.9 }, "PSL");
    expect(c1.keyframes).toEqual(c2.keyframes);
    const fs = gen.clipFor({ type: "fingerspell", text: "ALI", confidence: 1 }, "PSL");
    expect(fs.keyframes).toHaveLength(3);
    const num = gen.clipFor({ type: "number", value: "42", confidence: 1 }, "ASL");
    expect(num.keyframes).toHaveLength(2);
  });

  it("animates rig across timeline and activates NMS on seek", () => {
    const avatar = createPlaceholderAvatar();
    const tl = buildTimeline(script);
    const player = new TimelinePlayer();
    player.loadScripts([script]);

    const t0 = tl.entries[0]!.tStart + 0.1;
    const s0 = player.applyAt(avatar.rig, avatar.face, tl, t0);
    expect(s0.entry?.token.type).toBe("sign");
    expect(s0.activeNms).toHaveLength(1);
    const pos0 = avatar.rig.bones.get("rightHand")!.getWorldPosition(new THREE.Vector3()).clone();

    const t2 = tl.entries[2]!.tStart + 0.1;
    const s2 = player.applyAt(avatar.rig, avatar.face, tl, t2);
    expect(s2.entry?.token.type).toBe("fingerspell");
    const pos2 = avatar.rig.bones.get("rightHand")!.getWorldPosition(new THREE.Vector3()).clone();
    expect(pos0.distanceTo(pos2)).toBeGreaterThan(0.01);

    // Seeking past end returns undefined entry cleanly.
    const after = player.applyAt(avatar.rig, avatar.face, tl, 99);
    expect(after.entry).toBeUndefined();
    avatar.dispose();
  });
});
