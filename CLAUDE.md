# CLAUDE.md — SignBridge Agent Guidelines

This repository implements **SignBridge** according to `signbridge_ide_prompt.md`.

## Key Rules
- Work in phases (Section 19). Finish and verify each phase (lint, typecheck, tests) before moving on.
- Record non-default decisions in `docs/DECISIONS.md` (ADR style).
- Never fake ML results silently: mark stubs with `# STUB:` / `// STUB:` and document them in `docs/STUBS.md`.
- Keep `packages/sign-core/schema/signscript.schema.json` as the single source of truth; regenerate TS + Pydantic types via `make gen` / `./dev.ps1 gen`.
- Accessibility (WCAG 2.2 AA, no sound-only feedback, RTL for `ur`/`ps`) and ethics (mandatory disclaimer, consent-first, draft signs hidden in prod) are hard requirements.
- On Windows, use `./dev.ps1` and run `pnpm install` outside restricted sandboxes if needed.
