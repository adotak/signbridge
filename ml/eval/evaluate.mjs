/**
 * Measures the PSL sign recogniser.
 *
 *   node ml/eval/evaluate.mjs <dataset-repo> <image-landmarks-dir> <world-landmarks-dir> \
 *     [track-dir] [real|sim]
 *
 * 1. Held-out sentences: signs cut out of the dataset's continuous sentence recordings, which are
 *    not used as templates. Same signer as the dictionary, so this does NOT show how well it works
 *    for other people.
 * 2. Simulated signers: dictionary recordings with changed hand angle, place, size, speed, finger
 *    shape and dropped frames. A stress test, not a substitute for real signers.
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  decodeTemplates,
  describeSign,
  distance,
  SignMatcher,
} from "../../packages/recognition/dist/index.js";
import { activeRange } from "../../packages/avatar/dist/index.js";
import { loadFrames } from "../../data/signs/landmarks.mjs";

const args = process.argv.slice(2);
const only = /^(real|sim)$/.test(args.at(-1)) ? args.pop() : undefined;
const [repo, imageDir, worldDir, trackDir] = args;
const SIGNS = join(dirname(fileURLToPath(import.meta.url)), "../../data/signs");
const index = JSON.parse(await readFile(join(SIGNS, "psl.templates.json"), "utf8"));
const templates = decodeTemplates(index, await readFile(join(SIGNS, "psl.templates.bin")));
const { signs } = JSON.parse(await readFile(join(SIGNS, "psl.clips.json"), "utf8"));
const letters = new Set(signs.filter((s) => s.letter).map((s) => s.clip_id));
const matcher = new SignMatcher(templates);
const ASPECT = 4 / 3;

let seed = 7;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const normal = () => Math.sqrt(-2 * Math.log(rand() + 1e-9)) * Math.cos(2 * Math.PI * rand());

function rotation(maxDeg) {
  const [a, b, c] = [0, 0, 0].map(() => (normal() * maxDeg * Math.PI) / 180);
  const [ca, sa, cb, sb, cc, sc] = [a, b, c].flatMap((t) => [Math.cos(t), Math.sin(t)]);
  const m = [
    [cb * cc, sa * sb * cc - ca * sc, ca * sb * cc + sa * sc],
    [cb * sc, sa * sb * sc + ca * cc, ca * sb * sc - sa * cc],
    [-sb, sa * cb, ca * cb],
  ];
  return (p) => m.map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]);
}

function simulate(frames, level) {
  const [r0, r1] = activeRange(frames);
  const body = frames.slice(Math.max(0, r0 - 2), r1 + 3);
  const n = Math.max(8, Math.round(body.length * (1 + normal() * 0.2 * level)));
  const bend = normal() * 0.25 * level;
  const per = Object.fromEntries(
    ["left", "right"].map((s) => [
      s,
      {
        rot: rotation(10 * level),
        dx: normal() * 0.05 * level,
        dy: normal() * 0.05 * level,
        size: 1 + normal() * 0.15 * level,
        fingers: Array.from({ length: 21 }, () => [0, 0, 0].map(() => normal() * 0.005 * level)),
      },
    ]),
  );
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const f =
      body[
        Math.min(
          body.length - 1,
          Math.max(0, Math.round((t + bend * t * (1 - t)) * (body.length - 1))),
        )
      ];
    const out = { pose: f.pose, poseWorld: f.poseWorld };
    const mid = [(f.pose[11][0] + f.pose[12][0]) / 2, (f.pose[11][1] + f.pose[12][1]) / 2];
    for (const s of ["left", "right"]) {
      const hand = f[s];
      if (!hand || rand() < 0.08 * level) continue;
      const p = per[s];
      const move = ([x, y, z]) => [
        mid[0] + (x - mid[0]) * p.size + p.dx,
        mid[1] + (y - mid[1]) * p.size + p.dy,
        z,
      ];
      out[s] = {
        image: hand.image.map(move),
        world: hand.world.map((q, k) =>
          p.rot(q.map((v, a) => v + p.fingers[k][a] + normal() * 0.0015 * level)),
        ),
      };
    }
    return out;
  });
}

const pct = (x) => `${(100 * x).toFixed(1)}%`;
const top = (ranks, k) => pct(ranks.filter((r) => r < k).length / ranks.length);
const rankOf = (d, id) => {
  const inMode = letters.has(id);
  const r = matcher.recognize(d, { topK: 50, allow: (x) => letters.has(x) === inMode });
  const at = r.matches.findIndex((m) => m.id === id);
  return { rank: at < 0 ? 999 : at, r };
};

// ---- 1. held-out sentences
if (only !== "sim") {
  const groups = JSON.parse(
    await readFile(join(repo, "parallel_texts/pk-sentence-mapping.json"), "utf8"),
  );
  const ranks = [];
  let accepted = 0;
  let wrong = 0;
  for (const { label, components } of groups.flatMap((g) => g.mapping)) {
    if (!components || !components.every((c) => templates.some((t) => t.id === c))) continue;
    const { frames } = await loadFrames(imageDir, worldDir, label, trackDir);
    const [a, b] = activeRange(frames);
    const signing = frames.slice(a, b + 1);
    // Cut the sentence into its signs where they fit their dictionary versions best.
    const N = signing.length;
    const grid = Array.from({ length: Math.ceil(N / 2) + 1 }, (_, i) => Math.min(N, i * 2));
    const cost = (c, s, e) => {
      if (e - s < 6) return Infinity;
      const d = describeSign(signing.slice(s, e), ASPECT);
      return d ? distance(d, templates.find((t) => t.id === c).descriptor) * (e - s) : Infinity;
    };
    let best = new Map([[0, { total: 0, cuts: [] }]]);
    for (const [ci, c] of components.entries()) {
      const next = new Map();
      for (const [s, state] of best) {
        for (const e of grid.filter((g) => g > s)) {
          if (ci === components.length - 1 && e !== N) continue;
          const total = state.total + cost(c, s, e);
          if (total < (next.get(e)?.total ?? Infinity))
            next.set(e, { total, cuts: [...state.cuts, [s, e]] });
        }
      }
      best = next;
    }
    const cuts = best.get(N)?.cuts;
    if (!cuts) continue;
    const line = components.map((c, i) => {
      const { rank, r } = rankOf(describeSign(signing.slice(...cuts[i]), ASPECT), c);
      ranks.push(rank);
      if (r.accepted) accepted++;
      if (r.accepted && rank !== 0) wrong++;
      if (process.env.VERBOSE && rank)
        console.log(
          "    ",
          c.slice(10),
          "->",
          r.matches
            .slice(0, 5)
            .map((m) => m.id.slice(10) + " " + m.distance.toFixed(2))
            .join(", "),
          cuts[i],
          N,
        );
      return `${c.slice(10)}#${rank + 1}(${r.matches[0].distance.toFixed(2)}${r.accepted ? " ok" : ""})`;
    });
    console.log(`  ${label.slice(10)}: ${line.join("  ")}`);
  }
  console.log(
    `held-out signs in sentences (n=${ranks.length}): top-1 ${top(ranks, 1)}, top-5 ${top(ranks, 5)}; ` +
      `accepted ${accepted}, of which wrong ${wrong}`,
  );
}

// ---- 2. simulated signers
for (const level of only === "real" ? [] : [0.7, 1, 1.5]) {
  for (const kind of ["words", "letters"]) {
    const pool = templates.filter((t) => letters.has(t.id) === (kind === "letters"));
    const step = kind === "words" ? 5 : 1;
    const ranks = [];
    let accepted = 0;
    let wrong = 0;
    for (let i = 0; i < pool.length; i += step) {
      const { frames } = await loadFrames(imageDir, worldDir, pool[i].id, trackDir);
      const d = describeSign(simulate(frames, level), ASPECT);
      if (!d) continue;
      const { rank, r } = rankOf(d, pool[i].id);
      ranks.push(rank);
      if (r.accepted) {
        accepted++;
        if (rank !== 0) wrong++;
      }
    }
    console.log(
      `simulated x${level} ${kind} (n=${ranks.length} of ${pool.length} classes): top-1 ${top(ranks, 1)}, top-5 ${top(ranks, 5)}; ` +
        `accepted ${pct(accepted / ranks.length)}, wrong among accepted ${pct(wrong / Math.max(1, accepted))}`,
    );
  }
}
