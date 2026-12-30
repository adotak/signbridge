/**
 * Builds SignBridge's sign data from the open Pakistan Sign Language dictionary.
 *
 *   node data/signs/build.mjs <dataset-repo> <image-landmarks-dir> <world-landmarks-dir> [track-dir]
 *
 * Source: https://github.com/sign-language-translator/sign-language-datasets (CC BY 4.0), signed at
 * the Hamza Foundation Academy for the Deaf, Lahore. See data/signs/README.md for the downloads.
 *
 * Writes, next to this script:
 *   psl.motion.bin / psl.index.json     avatar motion for every sign
 *   psl.templates.bin / .json           compact descriptors the camera recogniser matches against
 *   psl.clips.json                      words and length of every sign, input for build_seed.py
 */
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodeMotion, FRAME_BYTES, retarget } from "../../packages/avatar/dist/index.js";
import { describeSign, encodeTemplates } from "../../packages/recognition/dist/index.js";
import { loadFrames } from "./landmarks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FPS = 25; // as recorded; the avatar interpolates up to the screen's own rate
const [repo, imageDir, worldDir, trackDir] = process.argv.slice(2);
if (!worldDir)
  throw new Error("usage: build.mjs <dataset-repo> <image-dir> <world-dir> [track-dir]");

const mapping = JSON.parse(
  await readFile(join(repo, "parallel_texts/pk-dictionary-mapping.json"), "utf8"),
)[0].mapping;

const categories = Object.fromEntries(
  Object.entries(JSON.parse(await readFile(join(HERE, "categories.json"), "utf8"))).flatMap(
    ([name, labels]) => labels.split(" ").map((l) => [l, name]),
  ),
);

// Original video of each recording. Only names that signerVideoUrl() can't derive are stored.
const videoOf = Object.fromEntries(
  JSON.parse(await readFile(join(repo, "asset_urls/pk-dictionary-urls.json"), "utf8"))
    ["sign-dictionary"].flatMap((g) => Object.entries(g.file_to_url))
    .map(([file, url]) => [file.slice("videos/".length, -".mp4".length), url.split("/").pop()]),
);
const derivedVideo = (label) => `${label.replace(/[^A-Za-z0-9._-]+/g, ".").replace(/\.$/, "")}.mp4`;

const strip = (w) =>
  w
    .replace(/\(.*?\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const clips = {};
const letters = {};
const numbers = {};
const words = [];
const templates = [];
const chunks = [];
let start = 0;

for (const { label, token } of mapping) {
  if (!existsSync(join(imageDir, `${label}.landmarks-mediapipe-image.csv`))) {
    console.warn("no landmarks published:", label);
    continue;
  }
  const { frames, fps } = await loadFrames(imageDir, worldDir, label, trackDir);
  const motion = retarget(frames, { fps, aspect: 4 / 3, outFps: FPS });
  if (!motion) {
    console.warn("no usable motion:", label);
    continue;
  }
  clips[label] = { start, frames: motion.frames };
  chunks.push(encodeMotion(motion));
  start += motion.frames;

  // Fingerspelling uses the one-handed alphabet, which also covers most Urdu letters.
  const en = (token.en ?? []).filter((w) => !w.includes("handed-letter"));
  const ur = (token.ur ?? []).filter((w) => !w.includes("handed-letter"));
  const single = /^([a-z])\(single-handed-letter\)$/.exec(label.split("_")[1]);
  if (single) letters[single[1].toUpperCase()] = label;
  // "و" is also the word "and", whose sign is not the letter.
  const isWord = en.some((w) => /^[a-z]{2,}/.test(strip(w)));
  const urdu =
    isWord && !single ? [] : [...en, ...ur].map(strip).filter((w) => /^[\u0621-\u06d3]$/u.test(w));
  for (const ch of urdu) letters[ch] ??= label;
  const isLetter = Boolean(single) || urdu.length > 0 || /handed-letter/.test(label.split("_")[1]);
  for (const w of en) if (/^\d+$/.test(w)) numbers[w] = label;

  const usable = (list) => [
    ...new Set(list.map(strip).filter((w) => w.length > 1 && !/[\u{1F000}-\u{1FFFF}]/u.test(w))),
  ];
  words.push({
    clip_id: label,
    duration_ms: Math.round(((motion.frames - 1) / FPS) * 1000),
    category: isLetter
      ? "letters"
      : en.some((w) => /^[\d,]+$/.test(w))
        ? "numbers"
        : (categories[label.split("_")[1]] ?? "everyday"),
    letter: isLetter
      ? (single?.[1].toUpperCase() ?? urdu[0] ?? label.split("_")[1][0].toUpperCase())
      : undefined,
    en: label.endsWith("_i(me)") ? ["i"] : usable(en),
    ur: usable(ur),
    video: videoOf[label] === derivedVideo(label) ? undefined : videoOf[label],
  });
  // Matching uses the dataset's own tracks. Filling them in with the second pass was measured and
  // did not recognise more signs (docs/EVAL.md).
  const original = trackDir ? (await loadFrames(imageDir, worldDir, label)).frames : frames;
  const d = describeSign(original, 4 / 3);
  if (d) templates.push({ id: label, descriptor: d });
}
// The alphabet has no zero; signers use the O handshape.
numbers["0"] ??= letters.O;

const attribution =
  "Pakistan Sign Language dictionary by sign-language-translator, signed at Hamza Foundation Academy for the Deaf, Lahore";
const source_url = "https://github.com/sign-language-translator/sign-language-datasets";
const meta = { version: 1, sign_language: "PSL", license: "CC BY 4.0", attribution, source_url };

await writeFile(join(HERE, "psl.motion.bin"), Buffer.concat(chunks));
await writeFile(
  join(HERE, "psl.index.json"),
  JSON.stringify({
    ...meta,
    version: 2,
    fps: FPS,
    frameBytes: FRAME_BYTES,
    clips,
    letters,
    numbers,
  }),
);
const pack = encodeTemplates(templates);
await writeFile(join(HERE, "psl.templates.bin"), pack.data);
await writeFile(join(HERE, "psl.templates.json"), JSON.stringify({ ...meta, ...pack.index }));
await writeFile(
  join(HERE, "psl.clips.json"),
  JSON.stringify({ ...meta, signs: words }).replaceAll('{"clip_id"', '\n{"clip_id"'),
);
console.log(
  `${words.length} signs, ${Object.keys(letters).length} letters, ${Object.keys(numbers).length} numbers;`,
  `motion ${((start * FRAME_BYTES) / 1e6).toFixed(2)} MB, templates ${(pack.data.length / 1e6).toFixed(2)} MB`,
);
