/**
 * Recognises a sign by comparing it with recorded examples (dynamic time warping).
 *
 * One example per sign is enough to start, and every example a user adds makes it better for them.
 * Everything runs on the device: no video or landmarks are sent anywhere.
 */
import { FEATURES, HAND_FEATURES, mirrorDescriptor, STEPS, type Descriptor } from "./descriptor.js";

export interface Template {
  /** Clip id of the sign this is an example of. Several templates may share one id. */
  id: string;
  descriptor: Descriptor;
  /** Recorded by this user, so it matches their own signing better. */
  own?: boolean;
}

export interface Match {
  id: string;
  /** 0 = identical. */
  distance: number;
  /** Share of belief among the candidates, 0..1. Not a measured accuracy. */
  confidence: number;
}

export interface RecognitionResult {
  matches: Match[];
  /** True when the best match is close and clearly better than the runner-up. */
  accepted: boolean;
}

export const WEIGHTS = { position: 1.6, direction: 0.55, palm: 0.4, shape: 0.42, missing: 1.1 };
/** Tuned with ml/eval/evaluate.mjs. */
export const LIMITS = { maxDistance: 0.62, maxRatio: 0.9, temperature: 0.045 };
/** Steps that may be skipped at either end: how the hand rises and falls varies a lot. */
const SLACK = 3;
const BAND = 5;

const FEATURE_WEIGHTS = (() => {
  const w = new Float32Array(HAND_FEATURES);
  w.fill(WEIGHTS.position, 1, 3);
  w.fill(WEIGHTS.direction, 3, 6);
  w.fill(WEIGHTS.palm, 6, 9);
  w.fill(WEIGHTS.shape, 9);
  return w;
})();

function stepCost(a: Descriptor, ai: number, b: Descriptor, bi: number): number {
  let cost = 0;
  for (let h = 0; h < 2; h++) {
    const oa = (ai * 2 + h) * HAND_FEATURES;
    const ob = (bi * 2 + h) * HAND_FEATURES;
    const pa = a[oa]! > 0.5;
    const pb = b[ob]! > 0.5;
    if (pa !== pb) cost += WEIGHTS.missing;
    if (!pa || !pb) continue;
    let sum = 0;
    for (let j = 1; j < HAND_FEATURES; j++) {
      const d = a[oa + j]! - b[ob + j]!;
      sum += d * d * FEATURE_WEIGHTS[j]!;
    }
    cost += Math.sqrt(sum) * 0.7;
  }
  return cost;
}

export function distance(a: Descriptor, b: Descriptor, giveUpAt = Infinity): number {
  let prev = new Float32Array(STEPS + 1).fill(Infinity);
  let cur = new Float32Array(STEPS + 1);
  for (let j = 0; j <= SLACK; j++) prev[j] = j * 0.12;
  for (let i = 1; i <= STEPS; i++) {
    cur.fill(Infinity);
    let best = Infinity;
    const lo = Math.max(1, i - BAND);
    const hi = Math.min(STEPS, i + BAND);
    if (i <= SLACK) cur[0] = i * 0.12;
    for (let j = lo; j <= hi; j++) {
      const c = stepCost(a, i - 1, b, j - 1);
      const v = c + Math.min(prev[j - 1]!, prev[j]! + 0.08, cur[j - 1]! + 0.08);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best / STEPS > giveUpAt && i > SLACK) return Infinity;
    [prev, cur] = [cur, prev];
  }
  let end = prev[STEPS]!;
  for (let j = STEPS - SLACK; j < STEPS; j++) end = Math.min(end, prev[j]! + (STEPS - j) * 0.12);
  return end / STEPS;
}

export class SignMatcher {
  private templates: Template[] = [];

  constructor(templates: Template[] = []) {
    this.add(templates);
  }

  get size(): number {
    return new Set(this.templates.map((t) => t.id)).size;
  }

  add(templates: Template[]): void {
    this.templates.push(...templates);
  }

  /** Forget the user's own examples of a sign. */
  removeOwn(id: string): void {
    this.templates = this.templates.filter((t) => !(t.own && t.id === id));
  }

  recognize(
    query: Descriptor,
    opts: { topK?: number; allow?: (id: string) => boolean } = {},
  ): RecognitionResult {
    const topK = opts.topK ?? 5;
    const mirrored = mirrorDescriptor(query);
    const best = new Map<string, number>();
    for (const t of this.templates) {
      if (opts.allow && !opts.allow(t.id)) continue;
      let d = distance(query, t.descriptor);
      d = Math.min(d, distance(mirrored, t.descriptor) * 1.08);
      if (t.own) d *= 0.85;
      if (d < (best.get(t.id) ?? Infinity)) best.set(t.id, d);
    }
    const ranked = [...best].sort((a, b) => a[1] - b[1]).slice(0, Math.max(topK, 10));
    const top = ranked[0]?.[1] ?? Infinity;
    const scores = ranked.map(([, d]) => Math.exp((top - d) / LIMITS.temperature));
    const total = scores.reduce((s, x) => s + x, 0) || 1;
    const second = ranked[1]?.[1] ?? Infinity;
    return {
      matches: ranked
        .slice(0, topK)
        .map(([id, d], i) => ({ id, distance: d, confidence: scores[i]! / total })),
      accepted: top <= LIMITS.maxDistance && top / second <= LIMITS.maxRatio,
    };
  }
}

const QUANT = 42;

export interface TemplateIndex {
  steps: number;
  features: number;
  ids: string[];
}

export function encodeTemplates(templates: Template[]): { index: TemplateIndex; data: Uint8Array } {
  const size = STEPS * FEATURES;
  const data = new Int8Array(templates.length * size);
  templates.forEach((t, i) =>
    t.descriptor.forEach((v, j) => {
      data[i * size + j] = Math.max(-127, Math.min(127, Math.round(v * QUANT)));
    }),
  );
  return {
    index: { steps: STEPS, features: FEATURES, ids: templates.map((t) => t.id) },
    data: new Uint8Array(data.buffer),
  };
}

export function decodeTemplates(index: TemplateIndex, bytes: Uint8Array): Template[] {
  if (index.steps !== STEPS || index.features !== FEATURES) {
    throw new Error("Sign templates were built for another version. Run data/signs/build.mjs.");
  }
  const size = STEPS * FEATURES;
  const data = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return index.ids.map((id, i) => ({
    id,
    descriptor: Float32Array.from(data.subarray(i * size, (i + 1) * size), (v) => v / QUANT),
  }));
}
