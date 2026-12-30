# Architecture Decision Records

ADR format: Context → Decision → Consequences. Defaults come from Section 21 of the master prompt
(`signbridge_ide_prompt.md`). Every non-default choice gets its own ADR.

---

## ADR-0001 — Adopt the Section 21 defaults
**Status:** accepted (Phase 0)

| Topic | Decision |
|---|---|
| Sign languages | ASL (data-rich, validates the architecture) + PSL (local priority) |
| UI languages | English, Urdu, Pashto (RTL for ur/ps) |
| STT | `faster-whisper` small/medium in dev; Whisper tiny/base in-browser for edge demo |
| Avatar | Open-licensed VRM/glTF humanoid; procedural placeholder until one is vetted (ADR-0004) |
| Lexicon | 200–300 signs target; every unvalidated entry is `draft` and hidden in production |
| Recognition | Fingerspelling alphabet + 100 isolated signs initially |
| Hosting (demo) | Vercel (web) · Fly.io/Render (API) · Modal (GPU) · Cloudflare R2 · Neon/Supabase Postgres |
| Auth | Supabase Auth / Auth0 later; **guest mode** with short-lived JWT now |
| LLM | Optional, behind an interface; rule-based + local models by default |
| License | Apache-2.0 for code; lexicon/data license to be decided with the Deaf community |

## ADR-0002 — Development OS is Windows-native as well as Linux/macOS
**Context:** The primary developer works on Windows; Section 21 assumes Linux/macOS (Windows via WSL2).
**Decision:** Support Windows natively: `dev.ps1` mirrors every `Makefile` target, `.gitattributes`
normalises line endings, and the API runs on SQLite without Docker (`./dev.ps1 local`).
**Consequences:** Docker Compose remains the canonical full stack; SQLite mode is for dev/tests only
(Postgres-specific features — pgvector, RLS, JSONB GIN — are exercised in CI's `python-postgres` job).

## ADR-0003 — Portable ORM types; Alembic is the source of truth for Postgres
**Decision:** ORM models use `JSON().with_variant(JSONB)` and `JSON().with_variant(Vector(768))`, so unit
tests run on in-memory SQLite. The hand-written Alembic migration is canonical for Postgres
(extension, enums, HNSW and GIN indexes, RLS policies). A test renders the migration offline and
asserts it creates exactly the ORM's tables.

## ADR-0004 — Procedural placeholder avatar (instead of a VRM) in Phase 0
**Context:** No open-licensed VRM with ARKit-52 blendshapes and a full 15-bone/hand rig has been vetted
for license and Deaf-reviewer legibility yet.
**Decision:** `@signbridge/avatar` builds a procedural humanoid on a rig that uses **VRM 1.0 humanoid
bone names**, so clips authored now retarget to a real VRM later. Plain Three.js (not react-three-fiber)
is used inside the package to keep it framework-agnostic (it will also power the extension and SDK web
component). Listed in `STUBS.md`.

## ADR-0005 — Own accessible component library instead of shadcn/ui in Phase 0
**Decision:** `@signbridge/ui` ships a small set of WCAG-first primitives (Button, Toggle-switch, Slider,
Select, LiveRegion, Disclaimer) with 44px targets and visible focus. shadcn/ui may be adopted later via ADR
if the component count grows.

## ADR-0006 — Next.js 15 + next-intl 4 + Tailwind 4
**Decision:** Pin Next 15 (App Router, `middleware.ts`), next-intl 4 with locale-prefixed routes
(`/en`, `/ur`, `/ps`), Tailwind 4 (CSS-first config). Urdu uses a Nastaliq font stack with larger
line-height; Pashto uses Naskh. Fonts come from the system/local stack (no build-time font download) so
builds work offline.

## ADR-0007 — Single source of truth for `SignScript`
**Decision:** `packages/sign-core/schema/signscript.schema.json` (JSON Schema 2020-12) generates:
- TypeScript: `json-schema-to-typescript` → `packages/sign-core/src/generated/signscript.ts`
- Pydantic v2: `datamodel-code-generator` → `services/nlp/src/signbridge_nlp/generated/signscript.py`

Shared fixtures in `schema/examples/` are validated by Ajv (TS), `jsonschema` and Pydantic (Python).
CI fails if generated code is stale. Tokens are a tagged union (`sign` | `fingerspell` | `number`);
`number` was added to the spec's example so number-sign logic (Section 7.4) has a typed home.

## ADR-0008 — Python 3.14 locally, 3.12 in containers/CI, `requires-python >= 3.11`
**Decision:** The code targets 3.11 syntax (no PEP 695 generics). Containers/CI use 3.12 for wheel
availability of ML libraries; local dev works on any ≥ 3.11 interpreter.

## ADR-0009 — Data-driven YAML grammar rules + procedural placeholder clips (Phase 1)
**Context:** Phase 1 needs end-to-end text → gloss → synced avatar playback for both ASL and PSL without
hardcoding sign-language grammar or faking mocap clips.
**Decision:** Store grammar rules in `data/rules/{asl,psl}.yaml`, expand starter draft lexicon to 228
concepts + alphabets, and drive the Three.js rig with a `TimelinePlayer` using SLERP co-articulation over
clearly labelled placeholder poses (`isPlaceholder: true`). All unvalidated signs remain `draft`.

## ADR-0010 — MV3 extension build with Vite IIFE content script + lazy avatar chunk (Phase 2)
**Context:** Strict CSP on video sites (YouTube) blocks arbitrary ES module chunks in content scripts unless
self-contained or declared in `web_accessible_resources`, and Section 14 caps initial bundle size at 1.5 MB.
**Decision:** Build `content.js` as a self-contained IIFE via Vite (`scripts/build.mjs`), lazy-load
`avatar-loader.js` (Three.js + `@signbridge/avatar`) via `chrome.runtime.getURL`, and route API/WS calls
through the background service worker + offscreen document (`chrome.tabCapture`).

## ADR-0011 — Dual LiveKit token minting + built-in WebSocket room relay (Phase 3)
**Context:** LiveKit is the default SFU (Section 6), but local dev without Docker shouldn't fail if a
LiveKit server isn't running.
**Decision:** `POST /v1/calls/rooms/{room_id}/token` mints standard LiveKit JWTs when
`SIGNBRIDGE_LIVEKIT_*` is set, and falls back to a built-in FastAPI WebSocket room relay
(`WS /v1/calls/{room_id}/ws`) + WebRTC signaling so two-browser calls work out of the box. LiveKit is
available via `docker compose --profile livekit up`.

## ADR-0012 — Landmark-only recognition + honest synthetic benchmark (Phase 4)
**Context:** Real Deaf-signer video datasets require ethical consent and partner collection (Section 8.2),
which has not been completed yet.
**Decision:** Build the full normalized-landmark pipeline (`services/recognition`), consent-gated
`recognition_events` storage (`0003_recognition_events`), cached TTS adapter (`services/tts`), and
browser MediaPipe + Counter Mode UI (`apps/web`), while labeling the `ml/artifacts/*.npz` model card
and `EVAL.md` explicitly as a synthetic signer-independent benchmark until human video data is collected.

## ADR-0013 — Supabase Auth with the existing SQLAlchemy persistence layer
**Context:** Account authentication was a stub, while SignBridge already had a portable SQLAlchemy
schema and Alembic migrations for users, preferences, consent, and session data.
**Decision:** Use Supabase Auth for email/password signup and login. The API verifies Supabase access
tokens through the project's JWKS endpoint (or an explicitly configured legacy HS256 secret) and
creates/synchronizes the local `users` profile. Keep SQLAlchemy/Alembic as the persistence interface;
point `SIGNBRIDGE_DATABASE_URL` at Supabase Postgres to persist SignBridge data there.
**Consequences:** Supabase credentials remain API-side. The Supabase service-role key is not used;
database migrations must be applied to the Supabase Postgres database before deployment.

## ADR-0014 — Urdu source words map to lexicon lemmas; negation is scoped per clause
**Context:** Urdu and Pashto input produced no tokens at all, and moving every negation to the end of the
sentence could reverse its meaning ("Do not stop, take the medicine").
**Decision:** Map common Urdu words to lexicon lemmas in `data/rules/source_ur.yaml` and fingerspell every
unknown word instead of dropping it. Reorder each clause separately (split at commas and
`clause_connectors`). `NumberToken.value` now also accepts decimals such as `2.5`.
**Consequences:** The Urdu list is a draft (see STUBS S17). Consumers of `NumberToken` must accept a dot.

## ADR-0015 — Low-confidence recognitions are shown but never spoken
**Context:** Every prediction was added to the sentence and read aloud, including 20% guesses, and a held
sign was added again every 500 ms.
**Decision:** The API returns `accepted`, which is false when top-1 confidence is below `MIN_CONFIDENCE`
(0.5). Clients show the guess and ask the signer to repeat, but leave it out of the sentence and TTS. A sign
held in front of the camera counts once, until another sign is accepted or the hand leaves the frame.
**Consequences:** The cutoff is tuned on synthetic samples only. A confident prediction can still be wrong,
so it must be re-tuned on real signer data.

## ADR-0016 — Call rooms require a signed, room-scoped token
**Context:** The call WebSocket trusted `participant_id`, `name` and `consent` from the URL, so anyone could
take over another participant's place or skip consent.
**Decision:** `POST /v1/calls/rooms/{room_id}/token` always returns a `ws_token` (issuer `signbridge-call`,
valid for 2 hours, one room), and the WebSocket takes identity only from it. Reconnecting with the same token
replaces the old connection, which closes with code 4001. Bad tokens close with 1008.
**Consequences:** Clients must request a token before connecting. Anyone who knows a room code can still join
as a new participant, so room codes should be shared privately.

## ADR-0017 — Deployments fail closed, and run as a single replica for now
**Context:** The Kubernetes manifest set no environment, so the API would have run in development mode on
SQLite with the JWT secret published in this repository, letting anyone forge a login or an admin token. It
also ran 2–10 replicas while call rooms live in one process's memory.
**Decision:** `Settings` rejects the development secret and SQLite when `SIGNBRIDGE_ENV` is `staging` or
`production`, and rejects unknown environment names. The API image defaults to `production`. The manifest
reads a Kubernetes secret, runs one replica, and has no autoscaler.
**Consequences:** Scaling out needs the in-memory state (STUBS S18) moved to shared storage first.

## ADR-0018 — Real PSL recordings, and spelling instead of invented signs
**Context:** Six signs had hand-made poses. Every other sign played a movement computed from a hash of its name, and
letters used the bits of their character code. To a signer that is noise, and it looked like a working product.
**Decision:** Use the CC BY 4.0 `pk-hfad-1` dictionary (775 usable signs). `packages/avatar/src/retarget.ts` turns
landmarks into joint rotations, placing hands by inverse kinematics from their position relative to the shoulders.
`SignToken` gains optional `clip_id` and `duration_ms`. A token without `clip_id` is fingerspelled. The avatar never
moves for a word it has no recording of. One sign language never borrows another's recordings.
**Consequences:** ASL, which has no recordings, is now spelled completely. Real signs last 1–2 s, so
`mergeTimelines` squeezes a caption cue that would run into the next one.

## ADR-0019 — Recognition by example, on the device
**Context:** The previous classifier was trained and scored on random point clouds, one per gloss, so its 96.8% said
nothing about signing. There is one recording per PSL sign, too few to train a classifier for hundreds of signs.
**Decision:** Compare the camera's sign with the recordings by dynamic time warping over hand place, direction and
shape (`packages/recognition`). It runs in the browser. A user's corrections and taught signs are added as further
examples. When the best match isn't clearly better than the second, the app asks. The synthetic model, its training
script and the `/sign-recognition/frames` and `/sample-frame` endpoints are removed. `/sign-recognition/match` and
`/live/recognize` take a descriptor (672 numbers) instead of landmarks.
**Consequences:** The Python and TypeScript matchers must agree; both are tested against
`packages/recognition/test/fixtures/parity.json`. API clients that sent landmark frames must switch to descriptors.

## ADR-0020 — Users can teach signs
**Decision:** `/teach` records a sign three times and stores its motion and descriptors in `localStorage`. It then
works in both directions, including for ASL. Export and import are explicit file actions; nothing is uploaded.
**Consequences:** Clearing browser data deletes taught signs. Sharing them between users needs review and moderation.

## ADR-0021 — `connect-src` allow-list
**Context:** `@mediapipe/tasks-vision` sends usage metrics to Google and makes the app owner responsible for consent.
Version 0.10.18, used before, does so too.
**Decision:** A Content-Security-Policy limits connections to SignBridge, its API and the model download, which blocks
the metrics. **Consequences:** Any new service the web app calls must be added in `apps/web/next.config.ts`.

## ADR-0022 — Realistic signers from MakeHuman data
**Context:** The simple figure was hard to read and looked unfinished. Real signers' videos are only 640 × 480, and changing
a real person's likeness, or putting words in their hands, needs a consent nobody has given.
**Decision:** Build two people who don't exist from MakeHuman's CC0 data with our own converter
(`data/avatar/build_human.py`). Both share one skeleton and the simple figure's arm lengths, so every recorded sign plays on
all three. The picture never has fewer than 720 lines. **Consequences:** About 2 MB per person and about 31,000 triangles, slightly above
the 30,000 in the original brief. "Simple figure" stays available for slow phones and is used when the model can't load.

## ADR-0023 — Motion pack version 2
**Decision:** 25 frames per second instead of 15, plus brows, mouth, smile, lips and body turn: 105 bytes per frame, 3.1 MB in
total. Hands are placed by their middle and, near the face, relative to the face. `frameBytes` in the index keeps version 1
files and signs people taught earlier readable.

## ADR-0024 — Sentences from patterns, not from a language model
**Context:** "I doctor need" is understandable but clumsy. A language model would write fluent sentences the signer never said.
**Decision:** Small hand-written patterns that add only grammar words, fall back to the signed order, and always show the signs.

## ADR-0025 — Recordings stay on the device
**Decision:** `/collect` stores recordings in the browser and hands them over as a file. It uploads nothing, asks for a code
instead of a name, refuses to start without consent, and keeps video only when that box is ticked. The training script
rejects files without consent.

## ADR-0026 — Installable web app instead of a native rewrite
**Decision:** A service worker and manifest make the web app installable and usable offline. The network always comes first,
so data can't go stale; answers from the API and the signers' videos are never stored.
