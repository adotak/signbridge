import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { BodyFrame, Point3 } from "@signbridge/avatar";
import {
  decodeTemplates,
  encodeTemplates,
  mirrorDescriptor,
  SignMatcher,
  SignSegmenter,
  signsToText,
  WORD_BREAK,
  type TemplateIndex,
} from "../src/index.js";
import parity from "./fixtures/parity.json" with { type: "json" };

const data = new URL("../../../data/signs/", import.meta.url);
const templates = decodeTemplates(
  JSON.parse(readFileSync(new URL("psl.templates.json", data), "utf8")) as TemplateIndex,
  new Uint8Array(readFileSync(new URL("psl.templates.bin", data))),
);
const matcher = new SignMatcher(templates);

describe("SignMatcher on signs it has never seen", () => {
  for (const c of parity.cases) {
    it(`finds "${c.name}" in a sentence recording`, () => {
      const r = matcher.recognize(Float32Array.from(c.descriptor));
      expect(r.accepted).toBe(c.accepted);
      r.matches.forEach((m, i) => {
        expect(m.id).toBe(c.matches[i]!.id);
        expect(m.distance).toBeCloseTo(c.matches[i]!.distance, 3);
      });
      expect(r.matches[0]!.id).toBe(`pk-hfad-1_${c.name}`);
    });
  }
});

describe("SignMatcher", () => {
  const work = templates.find((t) => t.id === "pk-hfad-1_work")!;

  it("understands left-handed signing", () => {
    expect(matcher.recognize(mirrorDescriptor(work.descriptor)).matches[0]!.id).toBe(work.id);
  });

  it("learns the user's own sign and can forget it", () => {
    const m = new SignMatcher(templates);
    const query = Float32Array.from(parity.cases[2]!.descriptor);
    m.add([{ id: "own:PSL:water", descriptor: query, own: true }]);
    expect(m.recognize(query).matches[0]!.id).toBe("own:PSL:water");
    m.removeOwn("own:PSL:water");
    expect(m.recognize(query).matches[0]!.id).not.toBe("own:PSL:water");
  });

  it("doesn't guess when there is nothing to compare with", () => {
    expect(new SignMatcher().recognize(work.descriptor)).toEqual({ matches: [], accepted: false });
  });

  it("round-trips templates and rejects ones from another version", () => {
    const { index, data: bytes } = encodeTemplates([work]);
    expect(decodeTemplates(index, bytes)[0]!.descriptor[1]).toBeCloseTo(work.descriptor[1]!, 5);
    expect(() => decodeTemplates({ ...index, steps: 8 }, bytes)).toThrow(/build/);
  });
});

/** Right hand at (x, y); null = hand not visible. */
function frame(hand: [number, number] | null): BodyFrame {
  const pose = Array.from({ length: 33 }, (): Point3 => [0.5, 0.3, 0]);
  pose[11] = [0.65, 0.5, 0];
  pose[12] = [0.35, 0.5, 0];
  const pts = (x: number, y: number) => Array.from({ length: 21 }, (): Point3 => [x, y, 0]);
  return {
    pose,
    poseWorld: pose,
    ...(hand ? { right: { image: pts(...hand), world: pts(0, 0) } } : {}),
  };
}

describe("SignSegmenter", () => {
  /** Runs a 25 fps hand path and returns when each sign ended, in ms. */
  function run(path: (ms: number) => [number, number] | null, totalMs: number): number[] {
    const seg = new SignSegmenter(4 / 3);
    const ends: number[] = [];
    for (let t = 0; t <= totalMs; t += 40) if (seg.push(frame(path(t)), t)) ends.push(t);
    return ends;
  }
  const wave = (ms: number): [number, number] => [0.4 + 0.1 * Math.sin(ms / 120), 0.5];

  it("ends a sign when the hands go down", () => {
    const ends = run((t) => (t > 400 && t < 1600 ? wave(t) : null), 3000);
    expect(ends).toHaveLength(1);
    expect(ends[0]).toBeGreaterThan(1600);
  });

  it("ends a sign on a short hold, and counts a held letter once", () => {
    expect(run(() => [0.4, 0.5], 4000)).toHaveLength(1);
  });

  it("separates letters held one after another", () => {
    const at = (t: number): [number, number] => [t % 2400 < 1200 ? 0.35 : 0.5, 0.5];
    expect(run(at, 4700)).toHaveLength(4);
  });

  it("survives short tracking gaps and ignores flickers", () => {
    expect(run((t) => (t > 1600 || t % 400 < 120 ? null : wave(t)), 3000)).toHaveLength(1);
    expect(run((t) => (t < 120 ? [0.4, 0.5] : null), 2000)).toHaveLength(0);
  });
});

describe("signsToText", () => {
  const w = (en: string, ur = "") => ({ en, ur });
  const l = (letter: string) => ({ en: letter, ur: letter, letter });

  it("joins words, spelled letters and questions", () => {
    expect(signsToText([w("me"), w("doctor"), w("need")], "en")).toBe("I doctor need.");
    expect(signsToText([l("A"), l("L"), l("I"), w("where")], "en")).toBe("Where Ali?");
    expect(signsToText([w("you"), w("name"), w("what")], "en")).toBe("What is your name?");
    expect(signsToText([l("A"), l("L"), l("I"), WORD_BREAK, l("K")], "en")).toBe("Ali K.");
    expect(signsToText([], "en")).toBe("");
  });

  it("writes Urdu in Urdu order", () => {
    const signs = [w("you", "آپ"), w("of", "کا"), w("name", "نام"), w("what", "کیا")];
    expect(signsToText(signs, "ur")).toBe("آپ کا نام کیا؟");
  });
});
