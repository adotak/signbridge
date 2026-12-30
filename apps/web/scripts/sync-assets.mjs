/**
 * Puts the sign data, the signers' 3D models and MediaPipe's runtime where the browser can load them (apps/web/public).
 * Runs before `dev` and `build`. With `--models` it also downloads the two tracking models, so the
 * camera works without internet; otherwise the browser fetches them from Google on first use.
 */
import { cp, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MODELS } from "../src/lib/models.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const signs = resolve(web, "../../data/signs");
const out = (dir) => join(web, "public", dir);
await Promise.all(
  ["signs", "avatars", "mediapipe", "models"].map((d) => mkdir(out(d), { recursive: true })),
);

for (const f of ["index.json", "motion.bin", "templates.json", "templates.bin", "clips.json"]) {
  await cp(join(signs, `psl.${f}`), join(out("signs"), `psl.${f}`));
}
for (const person of ["bilal", "ayesha"]) {
  await cp(join(web, "../../data/avatar", `${person}.glb`), join(out("avatars"), `${person}.glb`));
}
const vision = dirname(createRequire(import.meta.url).resolve("@mediapipe/tasks-vision"));
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  await cp(join(vision, "wasm", f), join(out("mediapipe"), f));
}

if (process.argv.includes("--models")) {
  for (const { file, url } of Object.values(MODELS)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    await writeFile(join(out("models"), file), Buffer.from(await res.arrayBuffer()));
    console.log(`saved public/models/${file}`);
  }
}
