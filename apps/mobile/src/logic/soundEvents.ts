/**
 * Sound-event awareness & haptic alert debouncer (Section 4.2 #6-7, Section 7.9).
 * Never relies on sound: every detected event maps to a visual alert + haptic pattern.
 */

export type SoundEventLabel =
  "doorbell" | "alarm" | "siren" | "baby_crying" | "phone_ringing" | "name_called";

export type HapticPattern = "double_tap" | "urgent_pulse" | "long_buzz";

export interface SoundAlert {
  label: SoundEventLabel;
  confidence: number;
  haptic: HapticPattern;
  captionTag: string;
  tsMs: number;
}

const HAPTIC_MAP: Record<SoundEventLabel, HapticPattern> = {
  doorbell: "double_tap",
  phone_ringing: "double_tap",
  name_called: "double_tap",
  baby_crying: "long_buzz",
  alarm: "urgent_pulse",
  siren: "urgent_pulse",
};

export class SoundEventDebouncer {
  private readonly lastFired = new Map<SoundEventLabel, number>();
  private readonly cooldownMs: number;
  private readonly threshold: number;

  constructor(cooldownMs = 4000, threshold = 0.65) {
    this.cooldownMs = cooldownMs;
    this.threshold = threshold;
  }

  evaluate(label: SoundEventLabel, confidence: number, nowMs = Date.now()): SoundAlert | null {
    if (confidence < this.threshold) return null;
    const prev = this.lastFired.get(label) ?? -Infinity;
    if (nowMs - prev < this.cooldownMs) return null;
    this.lastFired.set(label, nowMs);
    return {
      label,
      confidence,
      haptic: HAPTIC_MAP[label],
      captionTag: `[${label.replace("_", " ")}]`,
      tsMs: nowMs,
    };
  }
}

/** Check if a user's registered name appears in a live transcript segment. */
export function detectNameCalled(transcript: string, registeredName: string | null): boolean {
  if (!registeredName || !registeredName.trim()) return false;
  const escaped = registeredName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(transcript);
}
