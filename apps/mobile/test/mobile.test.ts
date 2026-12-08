import { describe, expect, it } from "vitest";
import { detectNameCalled, SoundEventDebouncer } from "../src/logic/soundEvents";
import { buildEmergencyShareUrl, QUICK_PHRASES } from "../src/logic/quickPhrases";

describe("SoundEventDebouncer", () => {
  it("fires haptic alert above threshold and debounces within cooldown", () => {
    const debouncer = new SoundEventDebouncer(4000, 0.65);
    expect(debouncer.evaluate("doorbell", 0.4, 1000)).toBeNull();
    const first = debouncer.evaluate("doorbell", 0.9, 1000);
    expect(first?.haptic).toBe("double_tap");
    expect(first?.captionTag).toBe("[doorbell]");
    // Suppressed within 4000 ms cooldown
    expect(debouncer.evaluate("doorbell", 0.95, 2500)).toBeNull();
    // Fires again after cooldown
    expect(debouncer.evaluate("doorbell", 0.95, 5500)).not.toBeNull();
  });

  it("detects registered name in transcript", () => {
    expect(detectNameCalled("Hey Ayesha, are you ready?", "Ayesha")).toBe(true);
    expect(detectNameCalled("Hello everyone", "Ayesha")).toBe(false);
  });
});

describe("QuickPhrases", () => {
  it("provides multilingual emergency cards and WhatsApp share URLs", () => {
    const amb = QUICK_PHRASES.find((q) => q.id === "qp_ambulance")!;
    expect(amb.emergency).toBe(true);
    expect(amb.text.ur).toContain("ایمبولینس");
    expect(buildEmergencyShareUrl(amb, "en")).toContain("https://wa.me/?text=");
  });
});
