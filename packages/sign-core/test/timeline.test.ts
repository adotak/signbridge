import { describe, expect, it } from "vitest";
import {
  buildTimeline,
  catchUp,
  entryAt,
  mergeTimelines,
  nominalTokenDuration,
  planFingerspelling,
  spelledText,
  type SignScript,
  type Token,
} from "../src/index.js";

const script: SignScript = {
  version: "1.0",
  sign_language: "PSL",
  source: { lang: "en", text: "Are you coming to class tomorrow?" },
  segments: [
    {
      id: "seg_001",
      tokens: [
        { type: "sign", gloss: "TOMORROW", sign_id: "psl_00231", confidence: 0.97 },
        { type: "sign", gloss: "CLASS", sign_id: null, confidence: 0.93 },
        { type: "fingerspell", text: "ALI", confidence: 1 },
        { type: "number", value: "3", confidence: 1 },
      ],
      nms: [],
      sentence_type: "yes_no_question",
    },
  ],
};

describe("fingerspelling", () => {
  it("6-letter word takes 1.2–2 s at normal speed", () => {
    const plan = planFingerspelling("Ayesha", { signLanguage: "PSL" });
    expect(plan.text).toBe("AYESHA");
    expect(plan.letters).toHaveLength(6);
    expect(plan.totalMs).toBeGreaterThanOrEqual(1200);
    expect(plan.totalMs).toBeLessThanOrEqual(2000);
    expect(plan.letters[0]!.handshape).toBe("PSL_A");
  });

  it("marks repeated letters and strips accents/punctuation", () => {
    const plan = planFingerspelling("Zoë-Ann", { signLanguage: "ASL" });
    expect(plan.text).toBe("ZOEANN");
    expect(plan.letters[5]!.repeated).toBe(true);
  });

  it("keeps Urdu letters instead of dropping them", () => {
    const plan = planFingerspelling("آئی پشاور", { signLanguage: "PSL" });
    expect(plan.text).toBe("ائیپشاور");
    expect(plan.letters).toHaveLength(8);
    expect(plan.letters[3]!.handshape).toBe("PSL_UR_پ");
  });

  it("speed scales duration and is clamped to 0.5–1.5", () => {
    const slow = planFingerspelling("HELLO", { signLanguage: "ASL", speed: 0.1 });
    const normal = planFingerspelling("HELLO", { signLanguage: "ASL", speed: 1 });
    expect(slow.totalMs).toBeCloseTo(normal.totalMs * 2, -1);
  });
});

describe("timeline", () => {
  it("builds contiguous entries with clip ids", () => {
    const tl = buildTimeline(script, { startAt: 10 });
    expect(tl.entries).toHaveLength(4);
    expect(tl.entries[0]!.tStart).toBe(10);
    for (let i = 1; i < tl.entries.length; i++) {
      expect(tl.entries[i]!.tStart).toBeCloseTo(tl.entries[i - 1]!.tEnd, 3);
    }
    expect(tl.entries[0]!.clipId).toBe("psl:gloss:TOMORROW:TOMORROW");
    expect(tl.entries[1]!.clipId).toBe("psl:gloss:CLASS:CLASS");
    expect(tl.entries[2]!.clipId).toBe("psl:fs:ALI");
    expect(tl.entries[3]!.clipId).toBe("psl:num:3");
  });

  it("fits into the source window by speeding up (max 1.5x)", () => {
    const timed = { ...script, source: { ...script.source, t_start: 5, t_end: 6 } };
    const tl = buildTimeline(timed);
    expect(tl.entries[0]!.speed).toBe(1.5);
    const roomy = { ...script, source: { ...script.source, t_start: 5, t_end: 60 } };
    expect(buildTimeline(roomy, { speed: 0.8 }).entries[0]!.speed).toBe(0.8);
  });

  it("gives a recorded sign its real length and a missing one the time to spell it", () => {
    const recorded = {
      type: "sign",
      gloss: "HELP",
      clip_id: "x",
      duration_ms: 1500,
      confidence: 1,
    } as const;
    expect(nominalTokenDuration(recorded, "PSL")).toBe(1.5);
    const spelled = { type: "sign", gloss: "EAT", source_word: "eating", confidence: 1 } as const;
    expect(nominalTokenDuration(spelled, "PSL")).toBeCloseTo(
      planFingerspelling("eating", { signLanguage: "PSL" }).totalMs / 1000,
    );
    expect(spelledText(spelled)).toBe("eating");
  });

  it("squeezes a cue that would run into the next one", () => {
    const cue = (t_start: number, t_end: number): SignScript => ({
      ...script,
      source: { ...script.source, t_start, t_end },
    });
    const merged = mergeTimelines([buildTimeline(cue(0, 0.5)), buildTimeline(cue(0.5, 9))]);
    for (let i = 1; i < merged.entries.length; i++) {
      expect(merged.entries[i]!.tStart).toBeGreaterThanOrEqual(merged.entries[i - 1]!.tEnd - 1e-3);
    }
    expect(merged.entries).toHaveLength(8);
  });

  it("entryAt finds the active token (seek support)", () => {
    const tl = buildTimeline(script, { startAt: 0 });
    const second = tl.entries[1]!;
    expect(entryAt(tl, (second.tStart + second.tEnd) / 2)).toBe(second);
    expect(entryAt(tl, -1)).toBeUndefined();
    expect(entryAt(tl, tl.duration + 1)).toBeUndefined();
  });
});

describe("live catch-up policy", () => {
  const q: Token[] = [
    { type: "sign", gloss: "UM", confidence: 1 },
    { type: "sign", gloss: "GO", confidence: 1 },
    { type: "sign", gloss: "UH", confidence: 1 },
    { type: "sign", gloss: "HOME", confidence: 1 },
  ];
  it("no change when within lag", () => {
    expect(catchUp(q, 2, 1).decision).toEqual({ speed: 1, dropped: 0, summarized: false });
  });
  it("speeds up first", () => {
    expect(catchUp(q, 3, 1).decision.speed).toBeCloseTo(1.2);
  });
  it("then drops fillers, then flags summarized", () => {
    const r = catchUp(q, 6, 1);
    expect(r.decision.speed).toBe(1.5);
    expect(r.decision.dropped).toBe(2);
    expect(r.queue.map((t) => (t.type === "sign" ? t.gloss : ""))).toEqual(["GO", "HOME"]);
    expect(r.decision.summarized).toBe(false);
    expect(catchUp(q, 20, 1).decision.summarized).toBe(true);
  });
});
