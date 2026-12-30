/** Reads the dataset's landmark CSVs: 33 body + 21 left + 21 right points, 5 values each, 25 fps. */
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

export async function loadFrames(imageDir, worldDir, label) {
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
    return frame;
  });
  return { frames, fps: 25 };
}
