/**
 * Timeline logic: SignScript -> Timeline of {token, t_start, t_end, clip_id, speed}.
 *
 * Pre-recorded mode: the timeline is anchored to the source segment's t_start and stretched /
 * compressed (within the 0.5x–1.5x speed bounds) to fit its duration, so the avatar can be
 * synced to `video.currentTime`.
 *
 * Live mode: segments are appended to a queue with a catch-up policy (Section 7.4).
 */
import type { SignScript, SignToken, Token } from "./generated/signscript.js";
import { clampSpeed, normalizeForFingerspelling, planFingerspelling } from "./fingerspelling.js";

export interface TimelineEntry {
  segmentId: string;
  tokenIndex: number;
  token: Token;
  /** Seconds, in media time. */
  tStart: number;
  tEnd: number;
  /** Lexicon clip id, or a synthetic id for fingerspelling / numbers. */
  clipId: string;
  speed: number;
}

export interface Timeline {
  signLanguage: string;
  entries: TimelineEntry[];
  /** Total duration in seconds. */
  duration: number;
}

/** Nominal (speed 1.0) durations in seconds. */
export const NOMINAL_SIGN_S = 0.6;
export const TRANSITION_S = 0.12;
export const NUMBER_DIGIT_S = 0.35;

/** What the avatar spells for a sign that has no recording: the word as it was said. */
export function spelledText(token: SignToken): string {
  const word = token.source_word ?? "";
  return normalizeForFingerspelling(word) ? word : token.gloss;
}

export function nominalTokenDuration(token: Token, signLanguage: string): number {
  switch (token.type) {
    case "sign":
      return token.clip_id
        ? (token.duration_ms ?? NOMINAL_SIGN_S * 1000) / 1000
        : planFingerspelling(spelledText(token), { signLanguage }).totalMs / 1000;
    case "fingerspell":
      return planFingerspelling(token.text, { signLanguage }).totalMs / 1000;
    case "number": {
      // Cardinal numbers up to two digits are a single sign; longer values are signed digit-by-digit.
      const digits = token.mode === "digits" || token.value.length > 2 ? token.value.length : 1;
      return digits * NUMBER_DIGIT_S + (digits > 1 ? 0.1 : 0.25);
    }
  }
}

export function clipIdFor(token: Token, signLanguage: string): string {
  const lang = signLanguage.toLowerCase();
  switch (token.type) {
    case "sign":
      return token.clip_id ?? `${lang}:gloss:${token.gloss}:${spelledText(token)}`;
    case "fingerspell":
      return `${lang}:fs:${token.text}`;
    case "number":
      return `${lang}:num:${token.value}`;
  }
}

export interface BuildTimelineOptions {
  /** User-selected signing speed 0.5–1.5. */
  speed?: number;
  /** Default start time when the source has no timestamps (seconds). */
  startAt?: number;
  /** Fit each segment group into the source t_start..t_end window when available. */
  fitToSource?: boolean;
}

export function buildTimeline(script: SignScript, opts: BuildTimelineOptions = {}): Timeline {
  const userSpeed = clampSpeed(opts.speed ?? 1);
  const lang = script.sign_language;
  const flat = script.segments.flatMap((seg) =>
    seg.tokens.map((token, tokenIndex) => ({ seg, token, tokenIndex })),
  );
  const nominal = flat.map(({ token }) => nominalTokenDuration(token, lang) + TRANSITION_S);
  const nominalTotal = nominal.reduce((a, b) => a + b, 0);

  const start = script.source.t_start ?? opts.startAt ?? 0;
  let speed = userSpeed;
  const fit = opts.fitToSource ?? true;
  if (fit && script.source.t_end !== undefined && script.source.t_start !== undefined) {
    const window = Math.max(0.01, script.source.t_end - script.source.t_start);
    // Speed needed to fit nominal content into the window; never slower than the user's choice.
    speed = clampSpeed(Math.max(userSpeed, nominalTotal / window));
  }

  const entries: TimelineEntry[] = [];
  let t = start;
  flat.forEach(({ seg, token, tokenIndex }, i) => {
    const dur = (nominal[i] ?? NOMINAL_SIGN_S) / speed;
    entries.push({
      segmentId: seg.id,
      tokenIndex,
      token,
      tStart: round3(t),
      tEnd: round3(t + dur),
      clipId: clipIdFor(token, lang),
      speed: round3(speed),
    });
    t += dur;
  });
  return { signLanguage: lang, entries, duration: round3(t - start) };
}

/** Binary search for the entry active at media time `t` (seconds). */
export function entryAt(timeline: Timeline, t: number): TimelineEntry | undefined {
  const e = timeline.entries;
  let lo = 0;
  let hi = e.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const m = e[mid]!;
    if (t < m.tStart) hi = mid - 1;
    else if (t >= m.tEnd) lo = mid + 1;
    else return m;
  }
  return undefined;
}

/**
 * Concatenate several timelines (e.g. one per caption cue), sorted by start time.
 * A cue that is still being signed when the next one starts is squeezed to finish in time, so
 * signing never drifts away from the video.
 */
export function mergeTimelines(timelines: Timeline[]): Timeline {
  const ordered = timelines
    .filter((tl) => tl.entries.length > 0)
    .sort((a, b) => a.entries[0]!.tStart - b.entries[0]!.tStart);
  const entries = ordered.flatMap((tl, i) => {
    const start = tl.entries[0]!.tStart;
    const end = tl.entries[tl.entries.length - 1]!.tEnd;
    const limit = ordered[i + 1]?.entries[0]!.tStart ?? Infinity;
    if (end <= limit || limit <= start) return tl.entries;
    const k = (limit - start) / (end - start);
    return tl.entries.map((e) => ({
      ...e,
      tStart: round3(start + (e.tStart - start) * k),
      tEnd: round3(start + (e.tEnd - start) * k),
      speed: round3(e.speed / k),
    }));
  });
  const first = entries[0];
  const last = entries[entries.length - 1];
  return {
    signLanguage: timelines[0]?.signLanguage ?? "ASL",
    entries,
    duration: first && last ? round3(last.tEnd - first.tStart) : 0,
  };
}

// ---------------------------------------------------------------------------
// Live catch-up policy
// ---------------------------------------------------------------------------

export const FILLER_GLOSSES = new Set(["UM", "UH", "LIKE", "WELL", "SO", "OK"]);

export interface CatchUpDecision {
  speed: number;
  dropped: number;
  summarized: boolean;
}

/**
 * Decide how to handle a backlog in live mode.
 * 1) increase speed up to 1.5x; 2) drop filler tokens; 3) flag "summarized" instead of lagging.
 * @param backlogS seconds of queued (nominal) signing
 * @param maxLagS  allowed lag (spec: 2.5 s)
 */
export function catchUp(
  queue: Token[],
  backlogS: number,
  userSpeed: number,
  maxLagS = 2.5,
): { queue: Token[]; decision: CatchUpDecision } {
  let speed = clampSpeed(userSpeed);
  if (backlogS / speed <= maxLagS) {
    return { queue, decision: { speed, dropped: 0, summarized: false } };
  }
  speed = clampSpeed(Math.max(speed, backlogS / maxLagS));
  if (backlogS / speed <= maxLagS) {
    return { queue, decision: { speed, dropped: 0, summarized: false } };
  }
  const kept = queue.filter((t) => !(t.type === "sign" && FILLER_GLOSSES.has(t.gloss)));
  const dropped = queue.length - kept.length;
  const ratio = queue.length ? kept.length / queue.length : 1;
  const remaining = backlogS * ratio;
  return {
    queue: kept,
    decision: { speed, dropped, summarized: remaining / speed > maxLagS },
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
