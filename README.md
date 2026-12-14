# SignBridge

Two-way accessibility platform bridging **spoken/written language ⇄ sign language** (live captions + 3D signing avatar, and sign-to-text with synthesized speech).

> **Important:** Sign output is machine-generated and may contain mistakes. For medical, legal or emergency situations use a certified human interpreter.

## 5-minute quickstart

### Option A — Full stack with Docker (Postgres+pgvector, Redis, MinIO, API, Web)
```bash
cp .env.example .env
make dev            # or on Windows: ./dev.ps1 dev
```
- Web app: http://localhost:3000 (redirects to `/en`; Urdu `/ur` and Pashto `/ps` with RTL)
- Hello Avatar: http://localhost:3000/en/hello-avatar
- API docs (OpenAPI 3.1): http://localhost:8000/docs
- MinIO console: http://localhost:9001

### Option B — Local dev without Docker (SQLite + Next.js dev server)
Prerequisites: Node 20+, pnpm 10+, Python 3.11+, `uv`.
```bash
make install        # or: ./dev.ps1 install   (also builds packages/*, which the apps import)
make gen            # regenerate TS + Pydantic SignScript types
# Terminal 1:
make api            # or: ./dev.ps1 api
# Terminal 2:
make web            # or: ./dev.ps1 web
```
On Windows you can run `./dev.ps1 local` to open both.

## Architecture overview

- `packages/sign-core`: Single source of truth for `SignScript` (`schema/signscript.schema.json`), generated TS types, fingerspelling planner, and timeline / catch-up engine.
- `packages/avatar`: Framework-agnostic Three.js humanoid rig (VRM 1.0 bone names, 15 finger bones/hand) + placeholder avatar renderer.
- `packages/ui`: Accessible WCAG 2.2 AA React primitives (44px targets, visible focus, live regions, mandatory disclaimer).
- `apps/web`: Next.js 15 App Router web app with `next-intl` (`en`, `ur`, `ps`) and RTL typography.
- `services/nlp`: Generated Pydantic v2 `SignScript` models and (Phase 1+) text → gloss pipeline.
- `services/api`: FastAPI gateway (guest JWT auth, preferences, append-only consents, right-to-erasure, feature flags, lexicon, Alembic migrations for Postgres+pgvector).
- `data/`: Lexicon seed (`lexicon_seed/`) and sign-language grammar rules (`rules/`).

## Supabase setup (accounts + persistent database)

The API supports Supabase email/password signup and login at `POST /v1/auth/signup` and
`POST /v1/auth/login`. Configure `SIGNBRIDGE_SUPABASE_URL` and `SIGNBRIDGE_SUPABASE_ANON_KEY`
in the API environment. Supabase email confirmation may be enabled; signup then returns
`confirmation_required: true`, and users can log in after confirming their address.

For persistent application data, set `SIGNBRIDGE_DATABASE_URL` to the Supabase Postgres connection
string from the project's **Connect** panel, using SQLAlchemy's `postgresql+psycopg://` driver
scheme and TLS. With the connection string in `.env`, apply the existing Alembic migrations with
`uv run --env-file .env alembic -c services/api/alembic.ini upgrade head` before starting the API.
The API keeps user profiles and SignBridge data in Postgres; Supabase Auth remains the identity
provider. Do not expose database credentials or a Supabase service-role key to the web client.
For legacy HS256 Auth projects only, set `SIGNBRIDGE_SUPABASE_JWT_SECRET`; asymmetric signing keys
are verified using the project's JWKS endpoint.

## How to add a sign language

1. Add an entry to `data/lexicon_seed/sign_languages.json` (code, name, region, fingerspelling set).
2. Add a starter lexicon file `data/lexicon_seed/signs_<code>.json` (mark unvalidated entries `status: "draft"`).
3. Add a grammar rule file `data/rules/<code>.yaml` (Phase 1).
4. Run `make seed` (or restart the API in dev). No code rewrite required.

## How to add a sign

1. Add an entry in `data/lexicon_seed/signs_<lang>.json` (or submit via the Deaf-reviewer tool in Phase 6).
2. Leave `status: "draft"` until a Deaf reviewer validates phonological metadata and motion clips. Draft signs are hidden in production.

## How to swap a model

All ML components (STT, text → gloss, motion generator, sign recognition, TTS) sit behind typed interfaces. See `docs/DECISIONS.md` and `docs/STUBS.md` for current implementations and planned replacements.

## Testing & checks

```bash
make test           # pytest + vitest across all packages
make lint           # ruff + mypy + prettier
make typecheck      # TypeScript strict across all workspaces
```

The apps and tests import the built output of `packages/*`. `make install` builds it. After changing or pulling
changes to those packages, or if you see "Failed to resolve entry for package", rebuild with `pnpm -r build`.

## Documentation

- [Architecture Decision Records](docs/DECISIONS.md)
- [Stubs & Mocks (honest list)](docs/STUBS.md)
- [Personas](docs/PERSONAS.md)
- [ERD](docs/ERD.md)
- [Privacy](docs/PRIVACY.md) · [Ethics](docs/ETHICS.md) · [Data Licenses](docs/DATA_LICENSES.md)
- [Demo Script](docs/DEMO.md) · [Eval Report](docs/EVAL.md) · [Runbook](docs/RUNBOOK.md)
