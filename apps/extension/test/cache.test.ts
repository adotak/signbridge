import { describe, expect, it } from "vitest";
import { LruCache } from "../src/shared/cache";
import { offlineTextToSignScript } from "../src/shared/translate";

describe("LruCache", () => {
  it("stores, retrieves, and evicts least-recently-used entries under cap", async () => {
    const cache = new LruCache<string>(80);
    await cache.set("a", "1234567890123456"); // ~36 bytes
    await cache.set("b", "1234567890123456"); // ~36 bytes -> total 72
    // Touch "a" so "b" becomes LRU
    expect(await cache.get("a")).toBe("1234567890123456");
    await cache.set("c", "1234567890123456"); // pushes > 80 -> evicts "b"
    expect(await cache.get("b")).toBeUndefined();
    expect(await cache.get("a")).toBe("1234567890123456");
    expect(await cache.get("c")).toBe("1234567890123456");
  });
});

describe("offlineTextToSignScript", () => {
  it("produces valid SignScript with fingerspelling for long OOV words and brow raise on questions", () => {
    const script = offlineTextToSignScript("Are you visiting Peshawar?", "PSL", 1, 4);
    expect(script.sign_language).toBe("PSL");
    expect(script.segments[0]?.sentence_type).toBe("yes_no_question");
    const tokens = script.segments[0]?.tokens ?? [];
    expect(tokens.some((t) => t.type === "fingerspell" && t.text === "PESHAWAR")).toBe(true);
    expect(script.segments[0]?.nms[0]?.action).toBe("raise");
  });

  it("keeps negation, decimals and Urdu words", () => {
    const say = (text: string) =>
      offlineTextToSignScript(text, "PSL").segments[0]!.tokens.map((t) =>
        t.type === "sign" ? t.gloss : t.type === "fingerspell" ? t.text : t.value,
      );
    expect(say("Don\u2019t take 2.5 mg")).toEqual(["NOT", "TAKE", "2.5", "MG"]);
    expect(say("I can't go")).toEqual(["I", "CAN", "NOT", "GO"]);
    expect(say("مجھے درد ہے")).toEqual(["مجھے", "درد", "ہے"]);
  });
});
