// @vitest-environment node
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { BodyFrame, Point3 } from "@signbridge/avatar";
import { pack, takeId, takeJson, WORDS, type Session, type Take } from "../src/lib/recordings";
import dictionary from "../../../data/signs/psl.clips.json" with { type: "json" };

const session = (code: string, change: Partial<Session["consent"]> = {}): Session => ({
  format: "signbridge-recordings-1",
  sign_language: "PSL",
  participant: { code, age_group: "18-29", region: "kp", hand: "right" },
  consent: {
    form: "test",
    adult_and_explained: true,
    positions: true,
    video: false,
    share_positions: true,
    share_video: false,
    ...change,
  },
});

/** A made-up movement: the right hand goes up, moves sideways, and comes down. */
function take(code: string, word: string, n: number, side: number): Take {
  const frames = Array.from({ length: 40 }, (_, i) => {
    const up = Math.sin((i / 39) * Math.PI);
    const body = (x: number, y: number): Point3 => [x, y, 0];
    const pose = Array.from({ length: 33 }, () => body(0.5, 0.3));
    pose[11] = body(0.62, 0.45);
    pose[12] = body(0.38, 0.45);
    pose[7] = body(0.55, 0.25);
    pose[8] = body(0.45, 0.25);
    const [hx, hy] = [0.35 + side * up, 0.95 - 0.5 * up];
    pose[16] = body(hx, hy);
    const points = Array.from({ length: 21 }, (_, k): Point3 => [
      (k % 5) * 0.01 + Math.floor(k / 5) * 0.012,
      -k * 0.004,
      0.001 * k,
    ]);
    const frame: BodyFrame = {
      pose,
      poseWorld: pose.map(([x, y]): Point3 => [x - 0.5, y - 0.6, 0]),
      right: { image: points.map(([x, y, z]): Point3 => [hx + x, hy + y, z]), world: points },
    };
    return { t: i * 40, frame };
  });
  return { id: takeId(code, word, n), word, ur: "سلام", aspect: 4 / 3, frames };
}

describe("recordings", () => {
  it("lists 50 words, most of them in the dictionary for comparison", () => {
    expect(WORDS).toHaveLength(50);
    expect(new Set(WORDS.map(([w]) => w)).size).toBe(50);
    const known = new Set(dictionary.signs.flatMap((s) => s.en));
    expect(WORDS.filter(([w]) => known.has(w)).length).toBeGreaterThanOrEqual(25);
  });

  it("stores positions and a code, never a name or a face mesh", () => {
    const saved = JSON.parse(takeJson(take("P01", "hello", 1, 0.2)));
    expect(Object.keys(saved)).toEqual(["word", "ur", "aspect", "frames"]);
    expect(Object.keys(saved.frames[0])).toEqual(["t", "pose", "poseWorld", "right"]);
    expect(saved.frames[0].pose).toHaveLength(33);
  });

  it("leaves video out of the file without consent for it", async () => {
    const withVideo = { ...take("P01", "hello", 1, 0.2), video: new Blob(["VIDEOBYTES"]) };
    const read = async (s: Session) => await (await pack(s, [withVideo])).text();
    expect(await read(session("P01"))).not.toContain("VIDEOBYTES");
    expect(await read(session("P01", { video: true }))).toContain("VIDEOBYTES");
  });

  it("makes files that the training script can learn from", async () => {
    const dir = mkdtempSync(join(tmpdir(), "signbridge-"));
    const paths: string[] = [];
    for (const [code, share] of [
      ["P01", true],
      ["P02", true],
      ["P03", false],
    ] as const) {
      const takes = [1, 2].flatMap((n) => [
        take(code, "hello", n, 0.25 + n * 0.01),
        take(code, "water", n, -0.2 - n * 0.01),
      ]);
      const blob = await pack(session(code, { share_positions: share }), takes);
      paths.push(join(dir, `${code}.zip`));
      writeFileSync(paths.at(-1)!, new Uint8Array(await blob.arrayBuffer()));
    }
    const out = join(dir, "signs.json");
    const script = join(__dirname, "../../../ml/train/train.mjs");
    const log = execFileSync("node", [script, ...paths, "--out", out, "--public"], {
      encoding: "utf8",
    });
    expect(log).toContain("P03: did not agree to open sharing, left out");
    expect(log).toContain("8 usable takes of 2 words by 2 people");
    expect(log).toMatch(/P01, learned from the others: 100% right first time/);
    const { format, signs } = JSON.parse(readFileSync(out, "utf8"));
    expect(format).toBe("signbridge-signs");
    expect(signs.map((s: { word: string }) => s.word)).toEqual(["hello", "water"]);
    expect(signs[0].examples).toHaveLength(4);
  });
});
