/**
 * Finds single signs in a live camera stream: a sign starts when a hand comes up, and ends when the
 * hands go down or stay still for a moment.
 */
import { raisedFrames, SIDES, type BodyFrame } from "@signbridge/avatar";

export type SegmenterState = "idle" | "signing" | "held";

export interface SignSegment {
  frames: BodyFrame[];
  /** Average camera frame rate during the sign. */
  fps: number;
}

export interface SegmenterOptions {
  /** Hands may vanish this long (blur, crossing) without ending the sign. */
  gapMs?: number;
  /** Staying still this long ends the sign, so letters can be held up one after another. */
  holdMs?: number;
  minMs?: number;
  maxMs?: number;
}

/** Movement below this many shoulder widths counts as still. */
const STILL = 0.09;

export class SignSegmenter {
  state: SegmenterState = "idle";
  private frames: { t: number; frame: BodyFrame; hands: [number, number][] }[] = [];
  private lastUp = -Infinity;
  private heldAt: [number, number][] = [];
  private readonly opts: Required<SegmenterOptions>;

  constructor(
    private readonly aspect: number,
    opts: SegmenterOptions = {},
  ) {
    this.opts = { gapMs: 350, holdMs: 650, minMs: 350, maxMs: 6000, ...opts };
  }

  reset(): void {
    this.state = "idle";
    this.frames = [];
    this.lastUp = -Infinity;
  }

  /** Hand positions in shoulder widths, for the raised hands only. */
  private hands(f: BodyFrame): [number, number][] {
    const l = f.pose[11]!;
    const r = f.pose[12]!;
    const width = Math.max(0.05, Math.abs(l[0] - r[0]) * this.aspect);
    return SIDES.flatMap((s) =>
      raisedFrames([f], s)[0]
        ? [
            [(f[s]!.image[9]![0] * this.aspect) / width, f[s]!.image[9]![1] / width] as [
              number,
              number,
            ],
          ]
        : [],
    );
  }

  private static moved(a: [number, number][], b: [number, number][]): number {
    if (a.length !== b.length) return Infinity;
    return Math.max(0, ...a.map((p, i) => Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1])));
  }

  private finish(state: SegmenterState): SignSegment | null {
    const up = this.frames.filter((f) => f.hands.length > 0);
    const long = up.length >= 4 && up[up.length - 1]!.t - up[0]!.t >= this.opts.minMs;
    const spanMs = this.frames[this.frames.length - 1]!.t - this.frames[0]!.t;
    const out = long
      ? {
          frames: this.frames.map((f) => f.frame),
          fps: ((this.frames.length - 1) * 1000) / Math.max(1, spanMs),
        }
      : null;
    this.frames = [];
    this.state = state;
    return out;
  }

  /** Feed every camera frame (`t` in ms). Returns the sign that has just ended, if any. */
  push(frame: BodyFrame, t: number): SignSegment | null {
    const hands = this.hands(frame);
    if (hands.length > 0) this.lastUp = t;
    const gone = t - this.lastUp > this.opts.gapMs;

    if (this.state === "held") {
      if (gone) this.reset();
      else if (hands.length > 0 && SignSegmenter.moved(hands, this.heldAt) > STILL * 2) {
        this.state = "signing";
      } else return null;
    }
    if (this.state === "idle") {
      if (hands.length === 0) return null;
      this.state = "signing";
    }

    this.frames.push({ t, frame, hands });
    if (gone) return this.finish("idle");
    if (t - this.frames[0]!.t > this.opts.maxMs) return this.finish("idle");

    const recent = this.frames.filter((f) => t - f.t <= this.opts.holdMs && f.hands.length > 0);
    const covered = this.frames[0]!.t <= t - this.opts.holdMs;
    if (
      covered &&
      hands.length > 0 &&
      recent.length >= 4 &&
      recent.every((f) => SignSegmenter.moved(f.hands, hands) < STILL)
    ) {
      this.heldAt = hands;
      return this.finish("held");
    }
    return null;
  }
}
