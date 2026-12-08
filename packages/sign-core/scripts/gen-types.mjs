// Generates TypeScript types from the SignScript JSON Schema (single source of truth).
// Usage: node scripts/gen-types.mjs [--check]
import { compileFromFile } from "json-schema-to-typescript";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(here, "../schema/signscript.schema.json");
const outPath = resolve(here, "../src/generated/signscript.ts");

const banner =
  "/* eslint-disable */\n// AUTO-GENERATED from schema/signscript.schema.json. Do not edit by hand.\n// Run `pnpm gen:types` to regenerate.\n";

const ts = await compileFromFile(schemaPath, {
  bannerComment: banner,
  additionalProperties: false,
  unreachableDefinitions: true,
  strictIndexSignatures: true,
  format: true,
  style: { semi: true, singleQuote: false, printWidth: 100, trailingComma: "all" },
});

if (process.argv.includes("--check")) {
  const current = await readFile(outPath, "utf8").catch(() => "");
  if (current.replace(/\r\n/g, "\n") !== ts.replace(/\r\n/g, "\n")) {
    console.error("Generated TS types are stale. Run `pnpm gen:types`.");
    process.exit(1);
  }
  console.log("TS types up to date.");
} else {
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, ts, "utf8");
  console.log(`Wrote ${outPath}`);
}
