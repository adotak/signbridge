# SignBridge

Two-way accessibility platform bridging **spoken/written language ⇄ sign language** (live captions + 3D signing avatar, and sign-to-text with synthesized speech).

> **Important:** Sign output is machine-generated and may contain mistakes. For medical, legal or emergency situations use a certified human interpreter.

## What it does

- **Text or speech → sign.** English, Urdu or Roman Urdu in; a realistic 3D signer (man or woman, drawn with at least 720
  lines) performs 775 signs recorded from real Pakistan Sign Language signers, at the recordings' own 25 frames per second,
  with their head turns, body turns and facial movement. Words without a recording are spelled, never made up.
- **Sign → text and speech.** The camera compares your signing with those recordings, on your device. It asks when it
  isn't sure, learns from your corrections, and turns the signs into a sentence ("i doctor need" → "I need a doctor.").
- **Dictionary** of every recorded sign, searchable in English and Urdu.
- **Teach a sign** that is missing, and it works in both directions.
- **Record signs:** a consent-first page for collecting recordings from more signers, and a script that learns from them.
- **Install it on a phone.** Open the site in the phone's browser and choose "Add to Home screen"; what you have used once
  also works without internet.
- Face-to-face mode, live calls where you can sign to the camera, signed video captions, and a browser extension. Interface in English, Urdu and Pashto.

**How well does it read signs?** On signs cut from real sentences by the same signers, the right word came first 50% of
the time and was in the top five 69% of the time (n = 26). It has not been measured on other people yet. See
[EVAL](docs/EVAL.md) and the [honest list of gaps](docs/STUBS.md).

The 3D signers are made from [MakeHuman](https://github.com/makehumancommunity/makehuman)'s CC0 data; they are not real people.

Sign recordings: [sign-language-translator](https://github.com/sign-language-translator/sign-language-datasets), CC BY 4.0,
signed at the Hamza Foundation Academy for the Deaf, Lahore.

## 5-minute quickstart

### Option A — Full stack with Docker (Postgres+pgvector, Redis, MinIO, API, Web)
```bash
cp .env.example .env
make dev            # or on Windows: ./dev.ps1 dev
```
- Web app: http://localhost:3000 (redirects to `/en`; Urdu `/ur` and Pashto `/ps` with RTL)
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
- `packages/avatar`: Three.js avatar (VRM 1.0 bone names, 15 finger bones per hand), recorded-motion player, and the converter from camera landmarks to avatar motion.
- `packages/recognition`: On-device sign recognition: finding signs in a camera stream, matching, and sentence building.
- `packages/ui`: Accessible WCAG 2.2 AA React primitives (44px targets, visible focus, live regions, mandatory disclaimer).
- `apps/web`: Next.js 15 App Router web app with `next-intl` (`en`, `ur`, `ps`) and RTL typography.
- `services/nlp`: Generated Pydantic v2 `SignScript` models and (Phase 1+) text → gloss pipeline.
- `services/api`: FastAPI gateway (guest JWT auth, preferences, append-only consents, right-to-erasure, feature flags, lexicon, Alembic migrations for Postgres+pgvector).
- `data/`: Recorded signs (`signs/`), lexicon seed (`lexicon_seed/`) and sign-language grammar rules (`rules/`).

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

- **For yourself:** use **Teach a sign** in the app.
- **For everyone:** add a recording to the dataset and rebuild `data/signs` (see [its README](data/signs/README.md)), then
  run `python data/lexicon_seed/build_seed.py`. Leave `status: "draft"` until a Deaf reviewer has checked it.

The camera models are downloaded from Google on first use. For offline use run
`pnpm --filter @signbridge/web assets --models` once.

## How to teach it from more signers

1. Print the consent form, then open **Teach a sign → Help SignBridge learn: record signs** with the signer (`/collect`).
   Each person signs 50 words five times. Everything stays in that browser until you download the `.zip`.
2. `node ml/train/train.mjs P01.zip P02.zip --out signs.json` prints how well signs are read for each person when
   SignBridge has learned only from the *others*, and writes a file for **Teach a sign → Import**.

Keep the `.zip` files private: they hold recordings of people. Never commit them.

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
