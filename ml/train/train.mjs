/**
 * Teaches SignBridge from recorded signers, and says honestly how much it helped.
 *
 *   node ml/train/train.mjs P01.zip P02.zip ... [--out signs.json] [--public]
 *
 * 1. Leaves each person out in turn: how well are their signs read when SignBridge has learned from
 *    everyone else? That is the number that matters for people it has never met.
 * 2. With --out, writes a file for "Teach a sign" > Import. Several people's examples of a word are
 *    kept together, and words the dictionary lacks get an avatar movement from the most typical
 *    take. --public keeps only people who agreed to share their positions as open data.
 *
 * SignBridge compares a sign with its examples, so "training" here means adding good examples. With
 * about 20 or more signers a neural network is worth trying; the same recordings will do for that.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeMotion, FRAME_BYTES, retarget } from "../../packages/avatar/dist/index.js";
import {
  decodeTemplates,
  describeSign,
  distance,
  SignMatcher,
} from "../../packages/recognition/dist/index.js";
import { frameRate, readSession } from "./recordings.mjs";

const args = process.argv.slice(2);
const outAt = args.indexOf("--out");
const out = outAt >= 0 ? args.splice(outAt, 2)[1] : undefined;
const publicOnly = args.includes("--public");
const zips = args.filter((a) => !a.startsWith("--"));
if (!zips.length)
  throw new Error("usage: train.mjs <recording.zip>... [--out signs.json] [--public]");

const SIGNS = join(dirname(fileURLToPath(import.meta.url)), "../../data/signs");
const json = async (name) => JSON.parse(await readFile(join(SIGNS, name), "utf8"));
const dictionary = decodeTemplates(
  await json("psl.templates.json"),
  await readFile(join(SIGNS, "psl.templates.bin")),
);
const wordOf = new Map((await json("psl.clips.json")).signs.map((s) => [s.clip_id, s.en]));
const letters = new Set(
  (await json("psl.clips.json")).signs.filter((s) => s.letter).map((s) => s.clip_id),
);

const examples = [];
for (const zip of zips) {
  const { session, code, takes } = await readSession(zip);
  if (publicOnly && !session.consent.share_positions) {
    console.log(`${code}: did not agree to open sharing, left out`);
    continue;
  }
  let unusable = 0;
  for (const take of takes) {
    const descriptor = describeSign(take.frames, take.aspect);
    if (descriptor) examples.push({ code, word: take.word, ur: take.ur, take, descriptor });
    else unusable++;
  }
  console.log(
    `${code}: ${takes.length} takes${unusable ? `, ${unusable} without clear hands` : ""}`,
  );
}
const people = [...new Set(examples.map((e) => e.code))];
const words = [...new Set(examples.map((e) => e.word))];

/** Share of signs read right, and right within the five choices the app offers. */
function score(test, train) {
  const matcher = new SignMatcher([
    ...dictionary.filter((t) => !letters.has(t.id)),
    ...train.map((e) => ({ id: `word:${e.word}`, descriptor: e.descriptor, own: true })),
  ]);
  const means = (id, word) => id === `word:${word}` || (wordOf.get(id)?.includes(word) ?? false);
  let [first, five] = [0, 0];
  for (const e of test) {
    const { matches } = matcher.recognize(e.descriptor, { topK: 5 });
    const at = matches.findIndex((m) => means(m.id, e.word));
    if (at === 0) first++;
    if (at >= 0) five++;
  }
  const pct = (n) => `${((100 * n) / test.length).toFixed(0)}%`;
  return `${pct(first)} right first time, ${pct(five)} among five choices`;
}

console.log(
  `\n${examples.length} usable takes of ${words.length} words by ${people.length} people`,
);
console.log(`dictionary only:            ${score(examples, [])}`);
if (people.length > 1) {
  for (const p of people) {
    const [own, others] = [
      examples.filter((e) => e.code === p),
      examples.filter((e) => e.code !== p),
    ];
    console.log(`${p}, learned from the others: ${score(own, others)}`);
  }
} else {
  console.log("Record at least two people to see how well it works for someone new.");
}

if (out) {
  const base64 = (bytes) => Buffer.from(bytes).toString("base64");
  const quantize = (d) =>
    Int8Array.from(d, (v) => Math.max(-127, Math.min(127, Math.round(v * 42))));
  const signs = [];
  for (const word of words) {
    const all = examples.filter((e) => e.word === word);
    // The most typical take: the one closest to all the others.
    const total = (e) => all.reduce((sum, o) => sum + distance(e.descriptor, o.descriptor), 0);
    const typical = [...all].sort((a, b) => total(a) - total(b));
    const motion = typical
      .map((e) =>
        retarget(e.take.frames, { fps: frameRate(e.take), aspect: e.take.aspect, outFps: 25 }),
      )
      .find(Boolean);
    if (!motion) continue;
    signs.push({
      id: `own:PSL:${word}`,
      lang: "PSL",
      word,
      urdu: typical[0].ur,
      durationMs: Math.round(((motion.frames - 1) / motion.fps) * 1000),
      fps: motion.fps,
      frameBytes: FRAME_BYTES,
      motion: base64(encodeMotion(motion)),
      // Two per person keeps the file small and still covers how people differ.
      examples: people.flatMap((p) =>
        typical
          .filter((e) => e.code === p)
          .slice(0, 2)
          .map((e) => base64(new Uint8Array(quantize(e.descriptor).buffer))),
      ),
    });
  }
  await writeFile(out, JSON.stringify({ format: "signbridge-signs", version: 1, signs }));
  console.log(`\nwrote ${signs.length} signs to ${out}. Import it on the "Teach a sign" page.`);
}
