import { describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { SignScript } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const schemaDir = join(here, "..", "schema");
const schema = JSON.parse(readFileSync(join(schemaDir, "signscript.schema.json"), "utf8"));
const examplesDir = join(schemaDir, "examples");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const AjvCtor = (Ajv2020 as any).default ?? Ajv2020;
const ajv = new AjvCtor({ allErrors: true, strict: true });
const validate = ajv.compile(schema);

describe("SignScript contract (shared fixtures with Python)", () => {
  const files = readdirSync(examplesDir).filter((f) => f.endsWith(".json"));

  it("has fixtures", () => {
    expect(files.length).toBeGreaterThanOrEqual(3);
  });

  for (const f of files) {
    const doc = JSON.parse(readFileSync(join(examplesDir, f), "utf8"));
    const shouldBeValid = f.startsWith("valid_");
    it(`${f} is ${shouldBeValid ? "valid" : "invalid"}`, () => {
      const ok = validate(doc);
      expect(ok, JSON.stringify(validate.errors)).toBe(shouldBeValid);
      if (ok) {
        // Type-level check: fixture conforms to the generated TS type.
        const typed: SignScript = doc as SignScript;
        expect(typed.version).toBe("1.0");
      }
    });
  }
});
