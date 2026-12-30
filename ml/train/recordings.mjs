/** Reads the .zip files made on the app's "Record signs" page. */
import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

function unzip(buf) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a .zip file");
  const files = new Map();
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const [method, size] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20)];
    const [name, extra, comment] = [28, 30, 32].map((o) => buf.readUInt16LE(at + o));
    const local = buf.readUInt32LE(at + 42);
    const path = buf.toString("utf8", at + 46, at + 46 + name);
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(from, from + size);
    if (method !== 0 && method !== 8) throw new Error(`${path}: unsupported compression`);
    files.set(path, () => (method === 8 ? inflateRawSync(data) : data));
    at += 46 + name + extra + comment;
  }
  return files;
}

/** One person's session, or an error when the file lacks the consent that recording requires. */
export async function readSession(path) {
  const files = unzip(await readFile(path));
  const session = JSON.parse(files.get("session.json")?.() ?? "null");
  if (session?.format !== "signbridge-recordings-1") {
    throw new Error(`${path}: not a SignBridge recording`);
  }
  if (!session.consent?.positions || !session.consent?.adult_and_explained) {
    throw new Error(`${path}: no consent for storing positions, so it is not used`);
  }
  const takes = [...files]
    .filter(([name]) => /^takes\/.+\.json$/.test(name))
    .map(([name, read]) => ({ id: name.slice(6, -5), ...JSON.parse(read()) }));
  return { path, session, code: session.participant.code, takes };
}

/** Even frame rate out of camera timestamps, as the avatar needs. */
export const frameRate = (take) => {
  const t = take.frames.map((f) => f.t);
  return ((t.length - 1) * 1000) / Math.max(1, t.at(-1) - t[0]);
};
