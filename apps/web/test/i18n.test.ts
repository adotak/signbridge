import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import ur from "../messages/ur.json";
import ps from "../messages/ps.json";
import { dirFor, LOCALES } from "../src/i18n/routing";

type Tree = { [k: string]: string | Tree };

function keys(obj: Tree, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );
}

function placeholders(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
}

function get(obj: Tree, path: string): string {
  return path.split(".").reduce<Tree | string>((o, k) => (o as Tree)[k]!, obj) as string;
}

describe("i18n", () => {
  const enKeys = keys(en as Tree).sort();

  for (const [name, msgs] of Object.entries({ ur, ps })) {
    it(`${name} has exactly the same keys as en`, () => {
      expect(keys(msgs as Tree).sort()).toEqual(enKeys);
    });
    it(`${name} keeps ICU placeholders`, () => {
      for (const k of enKeys) {
        expect(placeholders(get(msgs as Tree, k)), k).toEqual(placeholders(get(en as Tree, k)));
      }
    });
  }

  it("Urdu and Pashto are RTL, English LTR", () => {
    expect(LOCALES).toEqual(["en", "ur", "ps"]);
    expect(dirFor("ur")).toBe("rtl");
    expect(dirFor("ps")).toBe("rtl");
    expect(dirFor("en")).toBe("ltr");
  });
});
