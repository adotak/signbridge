/**
 * Can SignBridge read signing WITHOUT a pause after each sign? Measured on the dataset's sentences.
 *
 *   node ml/eval/continuous.mjs <dataset-repo> <image-landmarks-dir> <world-landmarks-dir>
 *
 * Every stretch of a sentence is compared with the dictionary, and the cheapest chain of signs is
 * kept. The result (docs/EVAL.md) is not good enough to offer, so the app still asks for pauses.
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  decodeTemplates,
  describeSign,
  SignMatcher,
} from "../../packages/recognition/dist/index.js";
import { activeRange } from "../../packages/avatar/dist/index.js";
import { loadFrames } from "../../data/signs/landmarks.mjs";

const [repo, imageDir, worldDir] = process.argv.slice(2);
const SIGNS = join(dirname(fileURLToPath(import.meta.url)), "../../data/signs");
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const templates = decodeTemplates(
  await json(join(SIGNS, "psl.templates.json")),
  await readFile(join(SIGNS, "psl.templates.bin")),
);
const { signs } = await json(join(SIGNS, "psl.clips.json"));
const letters = new Set(signs.filter((s) => s.letter).map((s) => s.clip_id));
const matcher = new SignMatcher(templates);
const STEP = 3; // frames
const [SHORTEST, LONGEST] = [9, 66];

const sentences = [];
for (const g of await json(join(repo, "parallel_texts/pk-sentence-mapping.json"))) {
  for (const { label, components } of g.mapping) {
    if (!components?.every((c) => templates.some((t) => t.id === c))) continue;
    const { frames } = await loadFrames(imageDir, worldDir, label);
    const [a, b] = activeRange(frames);
    const signing = frames.slice(a, b + 1);
    const n = signing.length;
    const pieces = [];
    for (let s = 0; s < n - SHORTEST; s += STEP) {
      for (let e = s + SHORTEST; e <= Math.min(n, s + LONGEST); e += STEP) {
        const end = n - e < STEP ? n : e;
        const d = describeSign(signing.slice(s, end), 4 / 3);
        if (!d) continue;
        const [m] = matcher.recognize(d, { topK: 1, allow: (id) => !letters.has(id) }).matches;
        pieces.push({ s, e: end, id: m.id, cost: m.distance * (end - s) });
      }
    }
    sentences.push({ components, n, pieces });
  }
}

function cheapest({ n, pieces }, perSign, perIdleFrame) {
  const best = Array(n + 1).fill(null);
  best[0] = { cost: 0, words: [] };
  const offer = (at, cost, words) => {
    if (!best[at] || cost < best[at].cost) best[at] = { cost, words };
  };
  for (let i = 0; i <= n; i++) {
    if (i > 0 && best[i - 1]) offer(i, best[i - 1].cost + perIdleFrame, best[i - 1].words);
    if (!best[i]) continue;
    for (const p of pieces)
      if (p.s === i) offer(p.e, best[i].cost + p.cost + perSign, [...best[i].words, p.id]);
  }
  return best[n].words;
}

function edits(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) =>
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (x === y ? 0 : 1))),
    );
    row = next;
  });
  return row[b.length];
}

const total = sentences.reduce((n, s) => n + s.components.length, 0);
console.log(`${sentences.length} sentences, ${total} signs`);
for (const perSign of [0, 2, 4, 8]) {
  for (const perIdleFrame of [0.6, 0.8]) {
    const out = sentences.map((s) => cheapest(s, perSign, perIdleFrame));
    const wrong = out.reduce((n, w, i) => n + edits(w, sentences[i].components), 0);
    console.log(
      `cost per sign ${perSign}, per idle frame ${perIdleFrame}: word error rate ${Math.round((100 * wrong) / total)}%`,
    );
  }
}
