/**
 * Reads the dataset's landmark CSVs: 33 body + 21 left + 21 right points, 5 values each, 25 fps.
 * With `trackDir` (see retrack.py) hands the dataset missed are filled in and faces are added.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

async function table(path) {
  const lines = (await readFile(path, "utf8")).trim().split("\n").slice(1);
  return lines.map((line) => {
    const v = line.split(",").map(Number);
    return Array.from({ length: 75 }, (_, i) => [v[i * 5], v[i * 5 + 1], v[i * 5 + 2]]);
  });
}

const tracked = (pts) => pts.some(([x, y]) => x !== 0 || y !== 0);
const dist = (a, b) => Math.hypot((a[0] - b[0]) * (4 / 3), a[1] - b[1]);

const PER_FRAME = 256;

/** Second tracking pass: hands and expression per frame, or null when it was not run. */
async function secondPass(trackDir, label) {
  const path = trackDir && join(trackDir, `${label}.track.bin`);
  if (!path || !existsSync(path)) return null;
  const buf = await readFile(path);
  const v = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const points = (at) =>
    Array.from({ length: 21 }, (_, i) => [...v.subarray(at + i * 3, at + i * 3 + 3)]);
  return Array.from({ length: v.length / PER_FRAME }, (_, f) => {
    const at = f * PER_FRAME;
    const hand = (side) =>
      Number.isNaN(v[at + side * 63])
        ? undefined
        : { image: points(at + side * 63), world: points(at + 126 + side * 63) };
    const [brow, mouthOpen, smile, pucker] = v.subarray(at + 252, at + 256);
    return { left: hand(0), right: hand(1), face: { brow, mouthOpen, smile, pucker } };
  });
}

export async function loadFrames(imageDir, worldDir, label, trackDir) {
  const again = await secondPass(trackDir, label);
  const image = await table(join(imageDir, `${label}.landmarks-mediapipe-image.csv`));
  const world = await table(join(worldDir, `${label}.landmarks-mediapipe-world.csv`));
  const frames = image.map((img, i) => {
    const w = world[i];
    const frame = { pose: img.slice(0, 33), poseWorld: w.slice(0, 33) };
    for (const [from, side] of [
      [33, "left"],
      [54, "right"],
    ]) {
      const pts = img.slice(from, from + 21);
      if (!tracked(pts)) continue;
      // Drop a hand that the tracker put on the wrong arm.
      const own = dist(pts[0], img[side === "left" ? 15 : 16]);
      const other = dist(pts[0], img[side === "left" ? 16 : 15]);
      if (own > other + 0.08) continue;
      frame[side] = { image: pts, world: w.slice(from, from + 21) };
    }
    const extra = again?.[i];
    if (extra) {
      for (const side of ["left", "right"]) frame[side] ??= extra[side];
      frame.face = extra.face;
    }
    return frame;
  });
  return { frames, fps: 25 };
}
