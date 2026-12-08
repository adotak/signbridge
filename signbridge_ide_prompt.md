# SIGNBRIDGE — MASTER BUILD PROMPT (for an AI coding agent in an IDE)

> Paste this whole file into your IDE agent (Claude Code, Cursor, Windsurf, Copilot Agent, etc.), or save it as `PROJECT_PROMPT.md` / `CLAUDE.md` in the repo root. "SignBridge" is a working name; rename freely.

---

## 0. ROLE, RULES OF ENGAGEMENT AND HOW TO WORK

You are a principal engineer and ML engineer building **SignBridge**, a two-way accessibility platform that bridges **spoken/written language ⇄ sign language**, delivered as (1) a browser extension, (2) a web app with video calls, (3) a mobile app with a camera/AR mode.

**Working rules (follow strictly):**

1. **Work in phases** (Section 19). Finish and verify one phase before starting the next. At the end of each phase, print: what was built, how to run it, what is mocked, what is next.
2. **Do not stop to ask questions.** Where this prompt is ambiguous, pick the stated default (Section 21), record the decision in `docs/DECISIONS.md` (ADR style), and continue.
3. **Everything must run locally** with one command (`make dev` or `docker compose up`). No hidden manual steps. No secrets in the repo; use `.env.example`.
4. **Never fake ML results silently.** If a model/dataset is unavailable, use a clearly labeled stub behind an interface (`# STUB:`), and list every stub in `docs/STUBS.md`.
5. **Write tests alongside code.** No phase is "done" without passing unit tests, and an integration or e2e test for its main flow.
6. **Type everything.** TypeScript `strict` on the frontend/extension; Python 3.11+ with type hints, `ruff`, `mypy`, and Pydantic v2 on the backend.
7. **Accessibility of the app itself is a hard requirement** (Section 13), since the users are disabled people. The UI must work without sound, with high contrast, and with screen readers.
8. **Ethics is a feature, not an afterthought** (Section 15). Implement the consent, privacy and limitation notices exactly as specified.
9. **Prefer boring, proven tech** where the product is not differentiated; spend complexity budget only on the sign pipeline.
10. If you must pick between "impressive demo" and "honest, reliable, smaller feature", pick the honest one.

---

## 1. PRODUCT VISION

**One sentence:** Make any video, call, or real-life conversation understandable to Deaf and hard-of-hearing people through live captions plus a sign-language avatar, and let sign-language users be understood by anyone through text and synthesized speech.

**Problem:** Captions alone are insufficient for many Deaf people. For many, a sign language (not the written/spoken language) is the first language, and reading captions in a second language is slower and loses tone, emphasis and grammar. Human interpreters are scarce and expensive, especially in Pakistan and the Global South. Mute or non-speaking people who sign are not understood by most hearing people.

**Product principles:**

- **"Nothing about us without us."** Deaf signers must co-design, validate vocabulary, and review avatar output. Build review tooling for them (Section 8.6).
- **Assistive, not a replacement for certified interpreters** in medical, legal and emergency contexts. Show this clearly in-app.
- **Privacy by default:** on-device processing wherever feasible; never store raw audio/video without explicit opt-in.
- **Low-bandwidth, low-end-device friendly:** Pakistan-relevant constraints (mid-range Android, patchy internet, load-shedding).
- **Multilingual and multi-sign-language:** a sign language is not a gesture version of English. Support multiple sign languages explicitly (Section 4.4).

---

## 2. USERS AND PERSONAS

1. **Deaf signer (primary).** First language is a sign language (e.g., Pakistan Sign Language, PSL). Wants a sign avatar beside videos/calls; reads captions as a secondary aid.
2. **Hard-of-hearing user.** Uses captions + partial audio + avatar; wants sound-event alerts, adjustable speed, and speaker labels.
3. **Mute / non-speaking signer.** Signs to camera; wants text and a natural-sounding voice for hearing people.
4. **Hearing person talking to a Deaf/mute person** (family, teacher, shopkeeper, doctor). Wants a simple flow: speak → they see signs; they sign → I see/hear it.
5. **Teacher / interpreter / Deaf community reviewer.** Reviews and corrects avatar output, contributes vocabulary, runs classroom mode.
6. **Developer / institution (B2B).** Wants an SDK/API for captions + sign avatar on their own site (universities, e-learning, banks, government portals).

Write persona docs to `docs/PERSONAS.md` including accessibility needs, devices, languages, and a user-journey for each.

---

## 3. FEATURE SCOPE (MODULES)

### Module A — Video → Sign (Browser Extension + Web)
Overlay a signing avatar next to any playing video (YouTube, Vimeo, lecture sites, local files, streaming sites where captions are legally accessible).

### Module B — Live Call → Sign (Video Calls)
Real-time: Speaker's speech → captions → sign avatar shown beside the speaker on the Deaf participant's screen. Works inside our own WebRTC call rooms (MVP) and as an extension overlay on Google Meet / Zoom Web / Teams Web (later phase).

### Module C — Camera / AR → Sign (Face-to-face)
Phone camera or AR glasses view. The system listens to nearby speech, shows live captions anchored near the speaker in the camera view, and places a sign avatar in the AR scene (WebXR / ARCore / ARKit).

### Module D — Sign → Text → Speech (Reverse direction)
Camera captures a signer; the pipeline recognizes fingerspelling + isolated signs + (stretch) continuous signing, produces text (and the glossed intermediate), displays it to the hearing person, and optionally speaks it using TTS.

### Module E — Shared platform services
Accounts, preferences, lexicon (sign dictionary), review/feedback tooling, analytics (privacy-preserving), developer API/SDK, admin.

---

## 4. DETAILED FEATURES

### 4.1 Core (MVP must-haves)

| ID | Feature | Acceptance criteria |
|---|---|---|
| C1 | Speech-to-text (STT) from tab audio / mic / uploaded file | WER target ≤ 15% on clean English, ≤ 25% Urdu on internal test set; streaming partial results < 1.2 s |
| C2 | Live caption overlay | Adjustable size/font/contrast/position; speaker labels; punctuation restored |
| C3 | Text → sign-language **gloss** translation | Rule-based + learned hybrid (Section 7.3); output is a structured gloss sequence with non-manual markers |
| C4 | 3D signing avatar rendered in browser | 30+ FPS on mid-range laptop; plays a gloss sequence with smooth co-articulation (blending) |
| C5 | Fingerspelling fallback | Any out-of-vocabulary word (names, brands, tech terms) is fingerspelled in the chosen sign language's manual alphabet |
| C6 | Playback sync | Avatar stays within ≤ 2.5 s of the speech in live mode; for pre-recorded video, avatar timeline is pre-computed and synced to `video.currentTime` (pause/seek/speed supported) |
| C7 | Avatar controls | Show/hide, position, size, picture-in-picture/draggable, signing speed (0.5×–1.5×), skin tone/outfit/background contrast presets |
| C8 | Sign → text (fingerspelling + 50–200 common signs) | Top-1 accuracy ≥ 85% on a held-out set of the supported vocabulary |
| C9 | Text-to-speech output | Multi-language voices, adjustable rate/pitch, "speak automatically" toggle |
| C10 | Consent & privacy UX | Explicit consent gate before mic/camera/recording; visible "listening/recording" indicator; one-click delete data |

### 4.2 Advanced / differentiators (what makes it stand out)

Implement as flagged features (`feature_flags` table; see Section 9) so they can ship incrementally.

1. **Multi-language input, signing output in the user's sign language.** Speech in English, Urdu, Pashto (important locally), Arabic, Hindi etc. → sign language chosen by the user (PSL, ASL, BSL, ISL…). Translate meaning, not words.
2. **Pashto + Urdu first-class support.** Most competitors ignore them. Fine-tune/evaluate STT for Pakistani-accented English, Urdu, Pashto (Whisper fine-tune / Common Voice / local data).
3. **Non-manual signals (NMS).** Eyebrows, head tilt, mouth shapes, gaze — carry grammar (questions, negation, conditionals). Avatar must animate face blendshapes, not just hands. Include a "question/negation/emphasis" layer driven by NLP (question detection, negation scope, sentiment).
4. **Tone and emotion layer.** Detect sentiment/arousal in speech (prosody + text) and reflect in avatar facial expression and caption styling (e.g., emphasis, urgency).
5. **Speaker diarization with multiple avatars or color-coded avatar.** In group calls/meetings: distinct avatar outfit/color per speaker, and caption colors matching.
6. **Sound-event awareness.** Not only speech: detect doorbell, alarm, siren, baby crying, phone ringing, name being called. Show visual alert + vibration (mobile/wearable) + caption tag like `[doorbell]`. (Use an audio-event model such as YAMNet/PANNs/AST.)
7. **"Name called" alert.** User registers their name; when someone says it nearby, haptic + visual alert.
8. **Domain glossaries.** Lecture mode (CS, medicine, law, Islamic studies, etc.): user/teacher uploads a glossary; unknown technical terms get a custom sign (from community lexicon) or consistent fingerspelling + inline definition on tap.
9. **Offline / low-connectivity mode.** On-device STT (Whisper tiny/base via WebGPU/WASM or whisper.cpp on mobile), cached lexicon + avatar clips; degrade gracefully to captions-only.
10. **Meeting & lecture summarizer.** After a call/lecture: transcript, summary, action items, key terms; exportable and optionally signed as a video clip.
11. **Replayable sign video export.** Render the avatar as a short MP4/WebM (for sharing a message in sign), e.g., "turn this announcement into a signed video."
12. **Two-way conversation mode ("Counter mode").** Split screen for face-to-face talk on one phone: hearing person speaks → signs+captions; signer signs → text+voice. Big readable UI, turn-taking indicators.
13. **Quick phrases / emergency mode.** One-tap phrases ("I am deaf", "Call an ambulance", "Where is the hospital?") in sign + text + speech; shows large full-screen card to hand to a stranger. Can send location via SMS/WhatsApp share intents.
14. **Learning mode for hearing people.** Tap any caption word → see its sign; daily vocabulary; quizzes using the camera (practice signing, system checks your sign). Gamification (streaks) but low-pressure.
15. **Community lexicon with Deaf-validated signs.** Users can propose new signs (record via webcam → landmarks + video), Deaf reviewers vote/validate; validated signs become avatar animations after retargeting. Region/dialect tags.
16. **Personalization.** Learns preferred speed, vocabulary variants (regional signs), frequently used names (stored as custom fingerspelling or custom signs), and caption style.
17. **Haptic channel.** Phone vibration patterns for speaker change, question mark, alert events; optional Bluetooth wearable (stretch).
18. **Lip-reading assist (stretch).** For hearing → Deaf in noisy environments: use video of the speaker's mouth to improve STT (audio-visual speech recognition, AV-HuBERT-style). Only if time permits.
19. **Sign → text with grammar correction.** Convert recognized gloss to fluent text in the target language via an LLM/NMT step (gloss → natural sentence), with confidence display and "was this correct?" feedback.
20. **AAC fallback for non-signers who are mute.** Symbol/picture-based sentence builder with predictive text and TTS, since not all mute people use sign language.
21. **Developer SDK + REST/WebSocket API.** Embed `<signbridge-avatar>` web component and captions on any website with a few lines; API keys, usage dashboard (Section 10).
22. **Education integrations.** LMS plugin concepts (Moodle/Google Classroom/Zoom Web), teacher dashboard for classroom mode with class-wide captions and sign.
23. **WhatsApp/voice-note bridge (stretch, high local impact).** Forward a voice note or video to the app → receive transcript + signed clip. (Use share-target on mobile before attempting official WhatsApp Business API.)
24. **Accessibility analytics for creators.** A tool for video creators: upload a video, get captions, sign track, and an accessibility score/checklist.

### 4.3 Honest limitations to surface in the UI
- "Sign output is machine-generated and may contain mistakes. For medical, legal or emergency situations use a certified human interpreter."
- Show a confidence indicator and a "Report a wrong sign" button on every sign segment.

### 4.4 Sign languages are different languages
Model `sign_language` as a first-class entity (`PSL`, `ASL`, `BSL`, `ISL`, …). Each has its own lexicon, grammar rules (word order, classifiers, use of space), fingerspelling alphabet (one-handed vs two-handed), and avatar clip set. **MVP ships PSL and ASL** (ASL has the most public data; PSL is the local priority). Architecture must make adding a language a data task, not a code rewrite.

---

## 5. SYSTEM ARCHITECTURE

```
                         ┌────────────────────────────────────────────┐
                         │                 CLIENTS                     │
                         │  Browser Extension (MV3)   Web App (Next)   │
                         │  Mobile App (RN/Expo)      AR (WebXR/ARCore)│
                         └───────┬─────────────┬─────────────┬────────┘
                                 │ WebSocket   │ REST/GraphQL│ WebRTC
                                 ▼             ▼             ▼
                 ┌──────────────────────────────────────────────────────┐
                 │                 API GATEWAY (FastAPI / Nginx)         │
                 │  Auth (JWT/OIDC) · Rate limit · Feature flags · WS hub│
                 └───┬──────────┬───────────┬───────────┬───────────────┘
                     │          │           │           │
              ┌──────▼───┐ ┌────▼────┐ ┌────▼─────┐ ┌───▼─────────┐
              │ STT Svc  │ │ NLP/Gloss│ │ Sign     │ │ Sign-Recog  │
              │ (Whisper │ │ Svc      │ │ Motion   │ │ Svc (CV)    │
              │  + VAD   │ │ (lang id,│ │ Planner  │ │ (MediaPipe  │
              │  + diar.)│ │ translate│ │ (gloss→  │ │  + Transf.) │
              └────┬─────┘ │ → gloss) │ │  clips)  │ └──────┬──────┘
                   │       └────┬─────┘ └────┬─────┘        │
                   │            │            │              │
              ┌────▼────────────▼────────────▼──────────────▼───────┐
              │   Message bus (Redis Streams / NATS) + Task queue     │
              └────┬──────────────┬───────────────┬──────────────────┘
                   │              │               │
           ┌───────▼───┐   ┌──────▼─────┐   ┌─────▼────────┐
           │ PostgreSQL│   │ Redis      │   │ Object store │
           │ +pgvector │   │ (cache,    │   │ (S3/MinIO:   │
           │           │   │  sessions) │   │  clips, exp.)│
           └───────────┘   └────────────┘   └──────────────┘
                   │
           ┌───────▼──────────────────────────────────┐
           │ Model registry + MLOps (MLflow/W&B, DVC)  │
           └──────────────────────────────────────────┘
```

**Two execution modes** (must both be supported behind the same interfaces):
- **Cloud mode:** heavy models on GPU services; thin clients.
- **Edge mode:** quantized models in-browser (WebGPU/WASM, `transformers.js`, ONNX Runtime Web, MediaPipe Tasks) or on-device mobile (whisper.cpp / TFLite / ONNX Mobile / Core ML). Chosen automatically by device capability + connectivity + user setting ("Private mode: never leave my device").

**Latency budget for live mode (end-to-end ≤ ~2.5 s p50, ≤ 4 s p95):**
- Audio capture + VAD chunking: ≤ 200 ms
- Streaming STT partial: ≤ 700 ms
- Sentence/segment boundary + gloss translation: ≤ 300 ms
- Motion planning + clip fetch (cached): ≤ 200 ms
- Render start: ≤ 100 ms
- Network + jitter buffer: remaining

---

## 6. TECH STACK (defaults; justify any change in an ADR)

**Monorepo** (`pnpm` workspaces + `uv`/`poetry` for Python), managed with `turbo` or `nx`.

| Layer | Choice | Notes |
|---|---|---|
| Web app | Next.js (App Router) + React + TypeScript, Tailwind, shadcn/ui, Zustand/Redux Toolkit | PWA, i18n via `next-intl` (en, ur, ps) with RTL support |
| 3D avatar | Three.js via react-three-fiber + drei; VRM/glTF avatar with ARKit-52 blendshapes + humanoid rig | Avatar must be loadable as `.vrm`/`.glb`; use `three-vrm` |
| Extension | Manifest V3, TypeScript, Vite + CRXJS; content script overlay in Shadow DOM; `chrome.tabCapture` + Offscreen Document for audio; Firefox build via WebExtension polyfill | Handle site CSP; no remote code execution |
| Mobile | React Native (Expo, dev client) with `react-native-vision-camera` + frame processors; native modules for ARCore/ARKit if needed (or Flutter as alternative via ADR) | Android-first (market), iOS second |
| AR | WebXR (Immersive AR) for Android Chrome; ARCore/ARKit for native; AR glasses (XREAL/Meta/Vision Pro) as stretch via WebXR | Spatial anchoring of caption + avatar near detected face/person |
| Video calls | WebRTC via LiveKit (self-hostable) | Server-side or client-side audio tap for STT; data channel for caption/sign messages |
| Backend API | Python FastAPI (async), Uvicorn/Gunicorn, Pydantic v2, SQLAlchemy 2 + Alembic | WebSocket endpoints for streaming |
| STT | `faster-whisper` (CTranslate2) / Whisper large-v3 (cloud), Whisper tiny/base quantized (edge) + Silero VAD + `pyannote.audio` (diarization) | Provide pluggable adapters (Deepgram/Azure/Google) behind the same interface |
| NLP | spaCy/Stanza (tokenize, POS, parse), fastText/langid (language ID), NLLB / MarianMT / an LLM API for translation & gloss, sentence-transformers for semantic lexicon lookup | LLM calls must be behind an interface and cacheable |
| Gloss → motion | Lexicon of motion-capture/keyframed clips + blending/IK planner (Section 7.4) | Optional neural motion generation later |
| Sign recognition (CV) | MediaPipe Holistic/Hands+Pose+FaceMesh landmarks → temporal model (1D-CNN/BiLSTM/Transformer) in PyTorch → ONNX/TFLite export | Landmark-based = privacy-friendly and lightweight |
| TTS | Cloud: Azure/Google/ElevenLabs adapter; Open: Piper / Coqui XTTS / MMS-TTS for Urdu/Pashto; Web Speech API fallback | Cache by (text, voice, rate) hash |
| Data | PostgreSQL 16 + pgvector; Redis 7; MinIO/S3; Alembic migrations | |
| Messaging | Redis Streams (MVP) → NATS/Kafka later | |
| ML ops | PyTorch, ONNX, DVC for datasets, MLflow/W&B for experiments, HuggingFace Hub for model hosting | |
| Auth | OIDC (Keycloak/Auth0/Supabase Auth) + JWT; anonymous guest mode with short-lived tokens | |
| Observability | OpenTelemetry, Prometheus + Grafana, Sentry, structured JSON logs | No PII in logs |
| CI/CD | GitHub Actions, Docker multi-stage, pre-commit, Renovate | |
| Infra | Docker Compose (dev), Kubernetes or Fly.io/Render/Railway (prod); GPU on Modal/RunPod/GCP/AWS; CDN (Cloudflare) for avatar/clip assets | |

---

## 7. CORE PIPELINES IN DETAIL

### 7.1 Audio capture
- **Extension:** `chrome.tabCapture.capture` (via offscreen document) to get tab audio; fall back to `getDisplayMedia({audio:true})`; for mic use `getUserMedia`. Resample to 16 kHz mono PCM; send 20–40 ms frames over WebSocket (Opus or raw PCM) or run locally.
- **Web/mobile:** `AudioWorklet` / native audio capture → VAD (Silero) → chunking (500–1000 ms windows, overlap) → streaming STT.
- **Echo/feedback guard:** if the app plays TTS, mute the capture or use echo cancellation to avoid captioning its own voice.
- **Noise robustness:** RNNoise/DeepFilterNet optional preprocessing; AGC on/off options.

### 7.2 Speech → text
- Streaming transcription with partial/final results; word timestamps for sync.
- Punctuation + casing restoration; number/date normalization.
- Language ID per segment; handle code-switching (Urdu–English mixing is common).
- Diarization (who spoke) with rolling speaker embeddings; stable speaker IDs per session.
- Confidence scores; low-confidence words visually marked.
- **Pre-recorded videos:** prefer existing platform captions (YouTube caption tracks, WebVTT/SRT) when present; otherwise generate offline using full-file transcription, which is higher quality and enables pre-computed sign timelines. Cache by media fingerprint (`hash(url|audio-fingerprint)`).

### 7.3 Text → Sign Gloss (the NLP heart)
Sign languages have their own grammar. **Do not do word-for-word mapping.** Implement a staged pipeline:

1. **Segmentation** — split into sign-able clauses (sentence boundaries, discourse markers).
2. **Normalization** — expand contractions, resolve numbers/dates/times/currency to sign-friendly forms, handle abbreviations.
3. **Linguistic analysis** — POS tags, dependencies, named entities, tense, negation scope, question type (wh-/yes-no), conditionals, quantifiers.
4. **Semantic simplification** — remove function words that have no sign (articles, auxiliary "to be" in many contexts), lemmatize, resolve pronouns to spatial indexing where the target language uses it.
5. **Reordering to target sign-language grammar** — e.g., ASL topic-comment, time-first ordering; PSL rules defined by Deaf reviewers (store as data-driven rule files `rules/psl.yaml`, `rules/asl.yaml`; do not hardcode).
6. **Lexicon lookup** — map lemmas → sign IDs:
   - exact match → synonym/semantic match via embeddings (`pgvector`) with a similarity threshold → compound decomposition → **fingerspelling fallback**.
   - Disambiguate polysemy using sentence context (WSD via embeddings/LLM).
7. **Non-manual layer** — attach NMS tracks: eyebrow raise for yes/no questions, furrow for wh-questions, headshake for negation, intensity modifiers, mouth morphemes.
8. **Output** — a typed `SignScript` JSON (schema below).

**Learned component:** a seq2seq model (fine-tuned NLLB/mT5/small LLM) for text → gloss, trained on aligned corpora (Section 8). Keep the **rule-based pipeline as the baseline and fallback**; use the learned model when its confidence passes a threshold. Evaluate both (Section 16).

**`SignScript` schema (contract between NLP and motion planner):**
```json
{
  "version": "1.0",
  "sign_language": "PSL",
  "source": {"lang": "en", "text": "Are you coming to class tomorrow?", "t_start": 12.4, "t_end": 14.1},
  "segments": [
    {
      "id": "seg_001",
      "tokens": [
        {"type": "sign", "gloss": "TOMORROW", "sign_id": "psl_00231", "confidence": 0.97},
        {"type": "sign", "gloss": "CLASS",    "sign_id": "psl_00877", "confidence": 0.93},
        {"type": "sign", "gloss": "YOU",      "sign_id": "psl_00012", "confidence": 0.99},
        {"type": "sign", "gloss": "COME",     "sign_id": "psl_00145", "confidence": 0.95},
        {"type": "fingerspell", "text": "ALI", "confidence": 1.0}
      ],
      "nms": [
        {"track": "brows", "action": "raise", "from_token": 0, "to_token": 3},
        {"track": "head", "action": "tilt_forward", "from_token": 3, "to_token": 3}
      ],
      "sentence_type": "yes_no_question",
      "emotion": {"label": "neutral", "intensity": 0.2},
      "speaker_id": "spk_1"
    }
  ]
}
```
Write JSON Schema + Pydantic models + TypeScript types generated from one source of truth (e.g., `datamodel-code-generator` / `json-schema-to-typescript`).

### 7.4 Sign Script → Avatar animation (motion planner)
**Strategy: Hybrid, starting simple (lexicon of clips), designed for later neural upgrade.**

- **Lexicon clips:** each sign = a short animation (bone rotations over time + face blendshape curves) stored as compressed binary (e.g., glTF animation or custom `.sbanim` with quantized quaternions) in object storage + CDN, with metadata (hand shape, location, movement, orientation, dominant hand, two-handed flag, duration, loop-ability).
- **Clip sources (in priority order):** (1) professional motion capture or Deaf-signer video → landmark extraction → retarget to avatar rig; (2) hand-keyframed signs by animators with Deaf review; (3) community-submitted signs validated by Deaf reviewers (Section 8.6).
- **Co-articulation / blending:** crossfade end pose of sign N into start pose of sign N+1 using per-bone SLERP with eased timing, hold/transition durations derived from clip metadata; avoid "robotic" resets to neutral.
- **IK:** wrist/hand targets for signing space (chest-height box in front of the body) to keep hands in correct locations even across avatars with different proportions.
- **Fingerspelling engine:** per-letter handshape poses + transitions; speed scaled so a 6-letter name takes ~1.2–2 s at normal speed.
- **Numbers:** dedicated number-sign logic (e.g., 1–10, teens, tens, hundreds, phone numbers read digit-by-digit).
- **Spatial grammar:** pronoun/verb agreement uses locus assignment (left/right signing space) tracked per conversation (e.g., person A → right; person B → left).
- **Timing & sync:** planner outputs a `Timeline` of `{token, t_start, t_end, clip_id, speed}`. Live mode: queue management with a "catch-up" policy (if the speaker is faster than the avatar, increase speed up to 1.5×, then drop low-information tokens (fillers), then show a "summarized" indicator rather than lag indefinitely).
- **Quality fallbacks:** if sign confidence is low or missing → fingerspell and show the caption word highlighted.
- **Future-ready interface:** `MotionGenerator` interface with implementations `LexiconMotionGenerator` (default) and `NeuralMotionGenerator` (stub: text/gloss → pose sequence via diffusion/transformer, e.g., Progressive Transformers / SignDiff-style research) so a model can be swapped in once data exists.

### 7.5 Avatar rendering
- VRM/glTF humanoid, ≥ 52 ARKit-style blendshapes, detailed hand rig (15 bones/hand), neutral outfit, clearly visible hands and face (contrasting background; recommended default is a plain contrasting backdrop and sleeves distinct from skin tone).
- Lighting that does not cast shadows over hands/face; optional "hands highlight" outline.
- Framing: waist-up, centered, hands always inside the frame; camera adjustable.
- Rendering performance: skinned mesh ≤ 30k triangles, KTX2/Basis textures, Draco/Meshopt compression, GPU instancing not needed; target 60 FPS desktop / 30 FPS mid-range mobile. Provide a "lite" 2D/2.5D mode (pre-rendered sprite/video clips) for low-end devices.
- **Multiple avatars** (diarization) — shared rig, different materials.
- **Virtual-camera/export:** render to `<canvas>` → `MediaStream`/WebCodecs for video call tiles and MP4/WebM export.

### 7.6 Video-call flow (as described by the product owner)
Example: Person A (hearing) and Person B (Deaf, has SignBridge) are on a call.
1. A speaks. A's client (or the SFU audio tap) streams audio to STT.
2. STT → text → gloss → `SignScript` (cloud or on B's device).
3. B's client receives `{captions, SignScript}` via the data channel/WebSocket (tiny payloads, not video) and renders an avatar **next to A's video tile**, plus captions.
4. **B is Deaf and so *sees* A's speech as signs/captions** (note: the product must not assume B can hear; for hard-of-hearing B, original audio remains available with an independent volume control).
5. If B signs to camera: B's client runs sign recognition **locally** (landmarks only), sends text (+ optional TTS audio) to A, who sees captions and hears synthesized speech.
6. Both sides see a "machine translation in use" indicator and a consent state for processing.
Decision: **send SignScript JSON, not rendered video** — saves bandwidth and lets every client render with its own avatar/preferences.

### 7.7 Sign recognition pipeline (CV) — Sign → Text
**Stage 1 — Landmark extraction:** MediaPipe Holistic (21 landmarks per hand, 33 pose, 468/478 face) on-device; normalize (translate to shoulder-center, scale by shoulder width), handle missing hands, left-handed signers (mirror augmentation), motion blur and low light.
**Stage 2 — Recognition (build incrementally):**
1. **Fingerspelling recognition** (static + dynamic letters): CNN/MLP on hand landmarks + temporal smoothing + language-model-assisted decoding (CTC + word lexicon/n-gram) so letter sequences become words.
2. **Isolated sign recognition (ISLR):** landmark sequences → Transformer/ST-GCN/BiLSTM classifier over N classes (start with 100–300 signs). Confidence + top-k display.
3. **Continuous sign language recognition (CSLR) — stretch:** CTC-based encoder (e.g., Conformer / TransformerEncoder over landmarks) → gloss sequence → gloss-to-text translation (seq2seq/LLM). Be honest in-app that this mode is experimental.
**Stage 3 — Sentence formation:** gloss sequence + context → fluent sentence (in the user's chosen output language: English/Urdu/Pashto) via NMT/LLM with a guard prompt that forbids adding content not implied by glosses; show both gloss and sentence.
**Stage 4 — Output:** live text bubble → optional TTS → conversation log. A "That's wrong" quick-correct (select from top-k alternatives or type) feeds the improvement dataset **only with consent**.
**Efficiency:** run at 15–30 FPS, frame-skipping on weak devices; ONNX/TFLite int8; target < 150 ms per inference step on mid-range Android.

### 7.8 AR flow
- Detect the speaker (face detection/pose) in the camera feed; anchor caption bubble near their head and place the avatar to their side or in a fixed screen "HUD" slot (user setting).
- Direction of sound: stereo/multi-mic phones can estimate direction of arrival (stretch); otherwise map speaker by diarization + face with lips moving (active speaker detection model, e.g., TalkNet-style, as a stretch).
- AR modes: **HUD mode** (simple overlay, works on all phones) → **World-anchored mode** (ARCore/ARKit/WebXR) → **Glasses mode** (stretch).
- Safety: never block the view; auto-hide overlays when the user is walking quickly/at roadsides (use motion sensors); respect battery/thermal limits.

### 7.9 Sound-event pipeline
Audio → log-mel → YAMNet/AST (ONNX) → top events above threshold → debounce → UI alert + haptics + notification (works when the app is in the background, with explicit permission). Allow users to enable/disable event categories and set sensitivity.

---

## 8. DATA, DATASETS AND MODEL TRAINING

> **Verify every dataset's license and availability before use; record it in `docs/DATA_LICENSES.md`. Do not scrape or use data that forbids it. Do not use signers' videos without proper consent.**

### 8.1 Candidate public datasets (check current status/licenses)
- **Sign recognition (isolated):** WLASL, MS-ASL, ASL-LEX/ASL Citizen, AUTSL (Turkish), SLR500/CSL (Chinese), Kaggle fingerspelling and ASL alphabet sets, Google "ASL Fingerspelling Recognition" competition data.
- **Continuous / translation:** RWTH-PHOENIX-Weather 2014T (German), How2Sign (ASL, with English translations), CSL-Daily, OpenASL, BOBSL (BSL, with restrictive license), YouTube-ASL.
- **Pakistan Sign Language:** public PSL alphabet/word datasets (e.g., Kaggle/GitHub "Pakistan Sign Language" sets), PSL dictionaries/portals from Deaf-organization resources — **plan to collect and validate your own data with Deaf signers** because public PSL data is small.
- **Speech:** Mozilla Common Voice (Urdu, English, Pashto), Fleurs, OpenSLR resources, local-accent English recordings (collected with consent).
- **Audio events:** AudioSet (ontology/weak labels), ESC-50, UrbanSound8K.
- **Text/gloss:** ASL gloss corpora, PHOENIX glosses, ASLG-PC12 (synthetic English-ASL gloss), plus self-built PSL gloss rules.

### 8.2 Data collection plan (own data — the real moat)
- Partner with Deaf associations/schools (e.g., local Deaf schools and community groups in Peshawar/KP), pay signers fairly, sign informed-consent forms (store consent records, allow withdrawal).
- Recording protocol: ≥ 3 signers per sign, varied lighting/backgrounds, 1080p@30fps, fixed camera + phone camera; capture dominant/non-dominant variants; two-handed and one-handed signs; include regional variants and tag them.
- Annotation tool (build it: Section 8.6): sign boundaries, glosses, translation, NMS labels, quality rating.
- Store only what is needed: raw video optional (encrypted), derived landmarks default.

### 8.3 Data engineering
- DVC-versioned datasets, `datasheets` per dataset (provenance, consent, license, biases).
- Landmark cache (Parquet/NPZ), deterministic train/val/test splits **by signer** (signer-independent evaluation to avoid inflated accuracy).
- Augmentation: mirroring, rotation, scaling, temporal warping, keypoint dropout, noise.
- Class imbalance handling and per-class metrics; hard-negative mining for similar signs.

### 8.4 Model training deliverables
- `ml/` package with reproducible configs (Hydra/OmegaConf), training scripts, evaluation scripts, exported ONNX/TFLite models, model cards (`MODEL_CARD.md`) listing intended use, data, metrics by signer/skin tone/lighting/age/gender (fairness slices), known failure modes.
- Baselines first (landmark MLP/BiLSTM), then Transformer; compare honestly.
- STT fine-tune (optional phase): Whisper LoRA on Urdu/Pashto/Pakistani-English; report WER before/after.
- Text→gloss model: fine-tune on rule-generated synthetic data + human-corrected data; evaluate with BLEU/ROUGE/chrF + human review.

### 8.5 Model registry & versioning
- Every model has `name@semver`, training data hash, metrics; the API reports the model version used in each response; support A/B and shadow deployments; fast rollback.

### 8.6 Deaf-reviewer tooling (build this — it is part of the product)
- Web tool where Deaf reviewers watch avatar output beside reference video, rate "understandable / natural / wrong", and flag errors per token.
- Sign submission & validation workflow (record → landmarks → avatar retarget preview → review votes → publish).
- Reviewer roles and compensation tracking; audit log of lexicon changes.

---

## 9. DATABASE DESIGN (PostgreSQL 16 + pgvector)

Provide Alembic migrations, seed data, and an ER diagram (`docs/ERD.md`, Mermaid). Minimum tables:

```
users(id, email NULL, display_name, auth_provider, role ENUM[user,reviewer,admin,developer],
      locale, created_at, deleted_at)
user_preferences(user_id FK, sign_language_id FK, caption_font_size, caption_contrast_mode,
      avatar_id FK, avatar_speed, avatar_position JSONB, haptics_enabled, private_mode BOOL,
      tts_voice_id, ui_language, name_alert_text, updated_at)
consents(id, user_id FK, type ENUM[mic,camera,recording,data_improvement,analytics],
      granted BOOL, version, granted_at, revoked_at)
sign_languages(id, code, name, region, fingerspelling_set, status)
signs(id, sign_language_id FK, gloss, lemma, pos, definition, handshape, location, movement,
      orientation, two_handed BOOL, dialect_tag, status ENUM[draft,in_review,validated,deprecated],
      embedding VECTOR(768), created_by FK, validated_by FK NULL, created_at)
sign_clips(id, sign_id FK, avatar_rig_version, storage_key, duration_ms, format, checksum,
      quality_score, created_at)
sign_video_refs(id, sign_id FK, storage_key, signer_id FK, consent_id FK, recorded_at)
signers(id, pseudonym, region, dominant_hand, consent_record_ref, compensation_ref, created_at)
glosses_rules(id, sign_language_id FK, rule_type, rule_yaml, version, status)
lexicon_proposals(id, proposer_id FK, sign_language_id FK, gloss, landmarks_storage_key,
      status, votes_up, votes_down, created_at)
reviews(id, reviewer_id FK, target_type ENUM[sign,clip,translation,recognition], target_id,
      rating_understandable, rating_natural, comment, created_at)
glossaries(id, owner_id FK, name, domain, visibility, created_at)
glossary_terms(id, glossary_id FK, term, sign_id FK NULL, fingerspell_override BOOL, definition)
sessions(id, user_id FK NULL, mode ENUM[video,call,ar,counter,upload], source_lang, sign_language_id FK,
      started_at, ended_at, device_info JSONB, edge_or_cloud, model_versions JSONB)
transcripts(id, session_id FK, speaker_label, t_start_ms, t_end_ms, text, lang, confidence)
sign_scripts(id, transcript_id FK, script JSONB, rules_version, model_version, created_at)
media_cache(id, fingerprint UNIQUE, source_url_hash, duration_ms, caption_track_ref,
      sign_timeline_ref, created_at, last_used_at)
recognition_events(id, session_id FK, predicted_gloss, top_k JSONB, sentence_text, confidence,
      user_correction TEXT NULL, correction_consented BOOL, created_at)
sound_events(id, session_id FK, label, confidence, ts)
quick_phrases(id, owner_id FK NULL, sign_language_id FK, text_i18n JSONB, sign_script JSONB, category, emergency BOOL)
feature_flags(key PK, enabled, rollout_percent, audience JSONB)
api_keys(id, owner_id FK, key_hash, name, scopes, rate_limit, created_at, revoked_at)
usage_metrics(id, api_key_id FK NULL, user_id NULL, metric, value, window_start)  -- aggregated, no PII
audit_log(id, actor_id, action, entity, entity_id, meta JSONB, ts)
exports(id, session_id FK, type ENUM[transcript,summary,sign_video], storage_key, expires_at)
```

**Data rules:**
- Row-level security for per-user data; soft-delete + hard-delete job within N days of a deletion request ("right to erasure").
- Retention: transcripts/sessions **off by default** (ephemeral) unless the user opts into history; configurable TTL.
- Encrypt PII columns and object-store media at rest (KMS/SSE); TLS everywhere; separate schema for reviewer/compensation data.
- Indexes: GIN on JSONB search keys, ivfflat/HNSW on `signs.embedding`, composite on `(session_id, t_start_ms)`.
- Local client storage (IndexedDB / SQLite on mobile): cached lexicon + clips, preferences, offline queue; sync with conflict-resolution (last-write-wins + server authority for lexicon).

---

## 10. API DESIGN

Provide an **OpenAPI 3.1** spec (auto-generated by FastAPI) + a typed TS client generated from it. Version all routes (`/v1`).

**REST (examples):**
- `POST /v1/auth/guest`, `POST /v1/auth/login`
- `GET/PUT /v1/me/preferences`
- `GET /v1/sign-languages`, `GET /v1/signs?query=&lang=&status=`, `GET /v1/signs/{id}/clip`
- `POST /v1/translate/text-to-sign` → `SignScript` (sync, for short text)
- `POST /v1/media/process` (upload or URL) → job id; `GET /v1/media/{job}` → captions + sign timeline when ready
- `POST /v1/sign-recognition/frames` (batch landmark sequences) → predictions
- `POST /v1/tts` → audio (cached)
- `POST /v1/summaries` (from transcript)
- `POST /v1/lexicon/proposals`, `POST /v1/reviews`
- `GET /v1/quick-phrases`, `POST /v1/exports/sign-video`
- Developer: `POST /v1/dev/keys`, `GET /v1/dev/usage`
- Privacy: `GET /v1/me/data-export`, `DELETE /v1/me`

**WebSocket (live):**
- `WS /v1/live/transcribe-and-sign?sign_lang=PSL&src_lang=auto` — client sends audio frames (binary), server sends events:
  `{"type":"partial_caption"|"final_caption"|"sign_script"|"sound_event"|"speaker_change"|"error", ...}`
- `WS /v1/live/recognize` — client sends landmark frames, server sends `{"type":"gloss"|"sentence", ...}` (or run entirely on device).
- Backpressure handling, reconnect with resume tokens, heartbeat, graceful degradation messages ("Server busy — switching to captions only").

**Cross-cutting:** JWT auth, per-key rate limits (Redis token bucket), idempotency keys, structured error model (RFC 7807), request IDs, pagination, ETags/caching headers for lexicon + clips (CDN).

**SDK:** `@signbridge/sdk` (TS) with `<signbridge-avatar>` Web Component, `attachToVideo(videoEl)`, `startLiveCaptions()`, events; plus a Python client. Publish docs + examples (`examples/`).

---

## 11. REPOSITORY STRUCTURE

```
signbridge/
├─ apps/
│  ├─ web/                # Next.js app (landing, app, call rooms, reviewer tool, admin)
│  ├─ extension/          # MV3 extension (content script, offscreen, popup, options)
│  ├─ mobile/             # React Native/Expo app (camera, AR, counter mode)
│  └─ docs-site/          # Docs (Docusaurus/Nextra)
├─ packages/
│  ├─ avatar/             # Three.js/VRM renderer + motion player + blending/IK
│  ├─ sign-core/          # SignScript types, timeline logic, fingerspelling engine (shared TS)
│  ├─ ui/                 # Accessible component library
│  ├─ sdk/                # Public SDK + web component
│  └─ config/             # eslint, tsconfig, tailwind presets
├─ services/
│  ├─ api/                # FastAPI gateway, auth, REST, WS hub
│  ├─ stt/                # Streaming STT + VAD + diarization
│  ├─ nlp/                # Language ID, normalization, gloss pipeline, rules/
│  ├─ motion/             # Motion planner / clip serving / exporter (video render)
│  ├─ recognition/        # Sign recognition inference
│  ├─ tts/                # TTS adapters + cache
│  └─ workers/            # Background jobs (media processing, exports, summaries)
├─ ml/
│  ├─ datasets/ (DVC)  ├─ training/  ├─ eval/  ├─ export/  └─ model_cards/
├─ data/
│  ├─ lexicon_seed/       # initial sign metadata (CSV/JSON)
│  └─ rules/              # asl.yaml, psl.yaml (grammar rules)
├─ infra/
│  ├─ docker/  ├─ k8s/ (helm)  ├─ terraform/  └─ github-actions/
├─ docs/
│  ├─ DECISIONS.md  PERSONAS.md  STUBS.md  DATA_LICENSES.md  ERD.md  PRIVACY.md  ETHICS.md  RUNBOOK.md
├─ tests/ (e2e: Playwright; load: k6/Locust)
├─ docker-compose.yml  Makefile  .env.example  README.md  CLAUDE.md
```

Make `README.md` excellent: 5-minute quickstart, architecture overview, how to add a sign language, how to add a sign, how to swap a model.

---

## 12. BROWSER EXTENSION SPECIFICS

- **Manifest V3**; permissions minimal: `activeTab`, `tabCapture`, `offscreen`, `storage`, `scripting`; host permissions requested **optionally per site**.
- **Content script** detects `<video>` elements (including YouTube SPA navigation and shadow DOM), injects an overlay in a **closed Shadow DOM** so page CSS can't break it; draggable/resizable avatar panel + caption bar; keyboard shortcuts (`Alt+S` toggle avatar, `Alt+C` captions, `Alt+↑/↓` speed).
- **Caption sources priority:** (1) existing track (`video.textTracks`/platform captions API) → (2) fetch caption file when permitted → (3) live STT from tab audio → (4) user-uploaded SRT/VTT.
- **Sync:** map caption cues to the sign timeline; handle seek, pause, playback rate, ads (YouTube ad detection → pause avatar), live streams.
- **Offline-first:** service worker caches lexicon + clips (IndexedDB, size-capped LRU).
- **Edge STT in extension:** `transformers.js`/ONNX Runtime Web with WebGPU (fallback WASM) inside the offscreen document; model download on demand with progress.
- **Compliance:** Chrome Web Store policies (single purpose, privacy disclosures, no remote code), Firefox AMO build. Don't bypass DRM; if audio can't be captured, fall back to platform captions only.
- **Video-call overlays** (Meet/Zoom Web/Teams Web): detect remote participant tiles (best effort, brittle selectors in a config file with remote update of selectors), position avatar adjacent to active speaker tile.

---

## 13. UX AND ACCESSIBILITY REQUIREMENTS (non-negotiable)

- **Never rely on sound** for any feedback; every alert has visual + haptic equivalents.
- WCAG 2.2 AA minimum (target AAA for contrast of captions/avatar surfaces); focus order, ARIA, keyboard-only operation, reduced motion option, screen-reader labels (some users are Deaf-blind: support braille display output via screen reader live regions and large-text modes).
- **Captions:** user-controlled size/font (including dyslexia-friendly), background opacity, 3-line max, minimum 4.5:1 contrast, no overlapping avatar.
- **Avatar legibility:** hands never cropped or occluded by UI; zoom-to-hands option; slow-motion replay of the last sign segment (tap to replay last 5 s).
- **RTL & Urdu/Pashto typography** (Nastaliq/Naskh fonts, correct shaping), bidi-safe captions, localized UI (en/ur/ps).
- **Onboarding** in sign language itself (short signed videos using the avatar or real signers), minimal text, pictographic icons.
- **Error states** are visual and plain-language; no audio-only tones.
- **Camera/AR UX:** large touch targets, one-handed use, auto-hide chrome, battery/thermal indicator.
- **User testing:** include Deaf and hard-of-hearing participants for every release; track SUS score, task success, comprehension tests.

---

## 14. NON-FUNCTIONAL REQUIREMENTS

- **Performance:** see Section 5 latency; avatar ≥ 30 FPS on 2019-era mid-range laptops; extension adds < 3% idle CPU; initial extension bundle < 1.5 MB (lazy-load models/avatar).
- **Scalability:** stateless services behind autoscaling; GPU inference with dynamic batching (e.g., Triton / vLLM-like server for LLM, CTranslate2 batching for STT); target 500 concurrent live sessions per GPU-node tier (document the load test, don't guess).
- **Reliability:** graceful degradation ladder: full (sign+captions) → captions only → local STT → cached last segments; SLO 99.5% for API.
- **Cost control:** cache everything cacheable (text→gloss, TTS, clips, media fingerprints); per-user/day quotas; edge mode as the free tier path; cost dashboard.
- **Internationalization:** all strings externalized; date/number formatting; pluralization.
- **Compatibility:** Chrome/Edge/Firefox (latest 2), Android 9+, iOS 15+.

---

## 15. PRIVACY, SECURITY, ETHICS, LEGAL

- **Consent-first:** granular, revocable, logged. Camera/mic indicators always visible. Call participants are notified when machine translation is processing their speech (and can opt out per call).
- **Data minimization:** landmark-only processing for sign recognition by default (no video leaves the device); audio streamed only when cloud mode is on and not "private mode"; no raw media storage by default.
- **Biometrics:** face/hand landmarks and voices are sensitive; treat as biometric data; do not use for identification; no face recognition features; document GDPR/CCPA/Pakistan's data protection requirements in `docs/PRIVACY.md`; DPIA template included.
- **Security:** OWASP ASVS L2 baseline; secrets in a vault; dependency scanning (Dependabot/Trivy), SAST (CodeQL/Semgrep), rate limiting, CSRF protection, strict CSP, signed extension updates, signed model artifacts, SBOM; pen-test checklist.
- **LLM safety:** prompt-injection isolation (treat transcripts as data), output validation against schemas, no tool access from transcript content, redaction of PII before external API calls when "private mode" is off but "redact PII" is on.
- **Fairness:** measure recognition accuracy across skin tones, lighting, hand size, age, gender, left/right-handedness, regional dialects; publish results in model cards; fix gaps before claiming support.
- **Community governance:** Deaf advisory board with veto on public claims and sign validation; credit and compensate contributors; open lexicon under a license decided with the community.
- **Marketing/claims honesty:** never claim "real-time sign language interpreter" equivalence; label as an assistive tool.
- **Safety-critical disclaimers:** medical, legal, emergency.
- **Content moderation:** community-submitted signs/phrases reviewed for abuse; report/appeal flow.

---

## 16. TESTING AND EVALUATION

**Software tests:** unit (Vitest/pytest), integration (docker-compose test stack), contract tests for `SignScript`, e2e (Playwright incl. extension testing with a persistent context), visual regression for avatar poses (snapshot of key frames), accessibility tests (axe-core, manual screen-reader scripts), load tests (k6 for WS), chaos tests (kill services, drop network).

**ML/NLP metrics (publish in `docs/EVAL.md`, reproducible):**
- STT: WER/CER by language/accent/noise level; latency percentiles.
- Text→gloss: BLEU/chrF vs references, rule coverage %, OOV→fingerspell rate, lexicon hit-rate.
- Avatar: **human evaluation by Deaf signers** (comprehension %, naturalness 1–5, error taxonomy: handshape/location/movement/NMS/timing), inter-rater agreement.
- Sign recognition: top-1/top-5 accuracy (signer-independent splits), per-class F1, confusion pairs, fingerspelling letter-error-rate/word-accuracy, end-to-end latency, performance by lighting/skin tone/camera quality.
- End-to-end: comprehension tests with real users (task-based), time-to-understand vs captions-only baseline, SUS, NASA-TLX for cognitive load.
- Regression gates in CI: if a new model lowers key metrics beyond a tolerance, the pipeline fails.

---

## 17. DEVOPS AND DEPLOYMENT

- **Environments:** local (docker-compose with CPU/small models) → staging → production. Seed scripts to create demo data (10–50 signs per language, sample videos).
- **Dockerfiles:** multi-stage, non-root, pinned versions; GPU images (CUDA) for STT/recognition/NLP; CPU fallbacks.
- **Orchestration:** Kubernetes (Helm) for production; for early-stage budget: Fly.io/Render/Railway for API + Modal/RunPod for GPU bursts + Cloudflare R2/S3 + Cloudflare CDN.
- **IaC:** Terraform modules (DB, buckets, k8s, secrets, DNS); environment promotion via GitHub Actions with manual approval to prod.
- **CI pipeline:** lint → typecheck → unit → build → integration → security scan → model-metric gate → deploy preview (Vercel/Netlify for web; extension build artifact uploaded).
- **Releases:** extension via Chrome Web Store/Firefox AMO (staged rollout), web via blue/green, mobile via EAS Build + Play Store (internal → closed → open testing) + TestFlight.
- **Observability:** dashboards for latency per pipeline stage, WER proxy (user corrections rate), error budget, GPU utilization, cost per session-hour; alerts to Slack/Email.
- **Backups:** PostgreSQL PITR, object-store versioning, tested restore runbook.
- **Cost estimate doc:** produce `docs/COSTS.md` with per-session-hour cost for cloud vs edge mode and projected monthly costs at 100 / 1,000 / 10,000 users.
- **Monetization (design for it, don't build early):** free tier (edge mode, limited hours), supporter plan, institutional licenses (universities, banks, govt), developer API usage plans, grants (disability-tech funds, UNESCO/UNICEF innovation programs). Keep core accessibility features free.

---

## 18. EXTRA CAPABILITIES THE PRODUCT OWNER MAY NOT HAVE LISTED (include in design; build as time permits)

1. **Sign-language-first UI** (onboarding and navigation available in signed video).
2. **Deaf-blind support:** braille display compatibility, large high-contrast modes, tactile/vibration-coded output, optional tactile-sign pipeline notes (research stub).
3. **Voice-to-sign for phone calls/voice notes:** record or import → transcript + signed clip.
4. **Public-service integrations:** kiosk/web-widget mode for banks, hospitals, government counters (tablet running Counter mode).
5. **Classroom mode:** teacher speaks → class tablets show avatar; lecture glossary preloaded; post-class notes.
6. **Broadcast mode:** TV news/embedded web players via SDK; sign track as an overlay with a separate video track export (WebVTT-like "sign cues" format `.sbsign`).
7. **Document-to-sign:** paste a paragraph/PDF page → signed video explanation with reading-level simplification.
8. **Reading-level simplifier:** plain-language rewrite before sign translation for complex text.
9. **Conversation memory for names:** custom people/places lexicon (family names fingerspelled consistently or assigned name-signs chosen by the Deaf user).
10. **Emergency geolocation card** with offline maps stub.
11. **Accessible meeting bot** (Zoom/Meet) that joins as participant to produce captions + sign tile (stretch, vendor-API dependent).
12. **Privacy dashboard:** shows what was processed, where (device/cloud), and one-tap delete.
13. **Impact analytics for NGOs/funders** (aggregate, privacy-preserving): hours of content made accessible.
14. **Open dataset program:** with consent, release de-identified PSL landmarks to advance research (a unique contribution for Pakistan).
15. **Research mode:** export logs/metrics for academic papers (supports a future thesis/publication).

---

## 19. PHASED ROADMAP WITH ACCEPTANCE CRITERIA

Each phase ends with a demo script, tests, and updated docs.

**Phase 0 — Foundations (1 week)**
Monorepo, CI, Docker Compose (Postgres+pgvector, Redis, MinIO), FastAPI skeleton with health/auth/feature flags, Next.js shell with i18n (en/ur/ps) + RTL, design system with accessibility baseline, `SignScript` schema + generated types, ADR/docs scaffolding.
*Done when:* `make dev` brings up everything; CI is green; a "hello avatar" page renders a rigged avatar T-pose.

**Phase 1 — Captions + Avatar MVP for pre-recorded video (2–3 weeks)**
Upload/URL video → captions (existing track or Whisper) → rule-based text→gloss (ASL or PSL seed, ~200 signs + fingerspelling) → lexicon clips → avatar timeline synced with a `<video>` player in the web app. Controls (speed, size, position, contrast).
*Done when:* a 2-minute video plays with synced captions + avatar; unknown words fingerspelled; pause/seek works; tests cover the pipeline; Deaf-reviewer feedback form exists.

**Phase 2 — Browser extension (2 weeks)**
Overlay on YouTube + generic `<video>`; use platform captions; tab-audio live STT via offscreen doc; options page; offline cache.
*Done when:* installable unpacked on Chrome/Edge; works on YouTube with captions; live STT works on a non-captioned video; no console errors; a11y checks pass.

**Phase 3 — Live calls (2–3 weeks)**
LiveKit rooms in the web app; per-participant STT; SignScript over data channel; avatar adjacent to the speaker tile; captions; consent + indicator UX; reconnection logic.
*Done when:* two browsers on a call show the correct avatar+captions on the Deaf side within the latency budget; load test of 50 concurrent rooms documented.

**Phase 4 — Sign → Text → Speech (3 weeks)**
MediaPipe landmark extraction in-browser; fingerspelling recognizer + isolated sign model (100–300 signs); gloss→sentence; TTS; counter mode UI.
*Done when:* ≥ 85% top-1 on signer-independent test for the starter vocabulary (documented honestly, with confusion matrix); live demo at ≤ 150 ms/step on a laptop; corrections UI (consent-gated) works.

**Phase 5 — Mobile app + AR (3–4 weeks)**
React Native app: camera mode (HUD AR first), counter mode, quick phrases/emergency, sound-event alerts + haptics, offline mode with Whisper-small/base; then world-anchored AR (ARCore) and WebXR experiment.
*Done when:* app runs on a mid-range Android; HUD captions+avatar over camera; offline captions-only works; sound alert fires with vibration.

**Phase 6 — Community & quality (ongoing)**
Reviewer tool, lexicon proposals/voting, glossary/lecture mode, summaries, export sign video, SDK + docs, analytics, fairness dashboards, Pashto/Urdu STT fine-tune.

**Phase 7 — Scale & hardening**
Perf/cost optimization, K8s, security review, privacy review, store submissions, grant-ready impact report.

---

## 20. RISKS AND MITIGATIONS

| Risk | Mitigation |
|---|---|
| Avatar signs are unnatural/incorrect → trust loss or harm | Deaf-in-the-loop review, confidence UI, "report wrong sign", conservative vocabulary, fingerspell fallback, disclaimers |
| Public PSL data is scarce | Own data-collection program with consent + pay; start with ASL pipeline to validate architecture, then add PSL data as it grows |
| Continuous sign recognition is research-grade and error-prone | Ship fingerspelling + isolated signs first; label CSLR experimental; always show confidence and alternatives |
| Latency too high for live use | Edge STT, chunked streaming, caching, catch-up policy, captions-first rendering |
| Cost of GPU inference | Edge mode default, caching, quotas, spot GPUs, quantization |
| Platform policies / DRM block audio capture | Use platform captions; user-provided SRT/VTT; clear messaging |
| Brittle call-overlay selectors (Meet/Zoom) | Own call rooms first; selector config updated remotely; best-effort claims |
| Privacy backlash (cameras/mics) | Local-first, consent UX, privacy dashboard, open documentation, no raw media storage |
| Bias across skin tone/lighting/handedness | Fairness slices in eval, diverse data collection, publish model cards |
| Cultural/dialect variation of signs | Region tags, multiple variants per concept, user-selectable preferences |
| Overclaiming to funders/users | Honest claims policy; independent evaluation with Deaf community |

---

## 21. DEFAULT DECISIONS (use these unless blocked; record ADRs)

- Primary dev OS: Linux/macOS; Windows via WSL2/Docker.
- Initial sign languages: **ASL (data-rich) + PSL (priority)**; initial UI languages: English, Urdu, Pashto.
- Initial STT: `faster-whisper` small/medium on CPU/GPU in dev; Whisper tiny/base in-browser for edge demo.
- Initial avatar: free/open rigged VRM/glTF humanoid with hand rig and blendshapes (e.g., from VRoid or an open-licensed model; check license); create a placeholder if none available.
- Initial lexicon: 200–300 signs (greetings, family, school, numbers, time, common verbs, questions) + manual alphabets; sources: open dictionaries/datasets with permissive license and Deaf-validated entries; **mark unvalidated entries `draft`** and hide them in production.
- Initial recognition vocabulary: fingerspelling alphabet + 100 isolated signs.
- Hosting for demo: Vercel (web) + Fly.io/Render (API) + Modal (GPU) + Cloudflare R2 + Neon/Supabase Postgres (pgvector).
- Auth: Supabase Auth or Auth0 for speed; guest mode enabled.
- LLM usage: optional, behind an interface; default to rule-based + local models so the product works without paid APIs.
- License: Apache-2.0 for code (decide with community for lexicon/data separately).

---

## 22. DELIVERABLES CHECKLIST (what the repo must contain at the end of each phase)

- Working code + `make dev` + seed data
- Tests passing in CI
- `README.md` (quickstart), `docs/` filled for the current phase
- ADRs for every non-default decision
- `docs/STUBS.md` listing every mock/stub honestly
- Updated OpenAPI + SDK types
- Demo script (`docs/DEMO.md`) with exact steps and expected outputs
- Metrics report (`docs/EVAL.md`) with real numbers or clearly marked "not yet measured"

---

## 23. YOUR FIRST ACTIONS (start now)

1. Create the monorepo skeleton exactly as in Section 11 with tooling (pnpm, uv, ruff, eslint, prettier, husky, commitlint) and `docker-compose.yml` (Postgres+pgvector, Redis, MinIO, API, web).
2. Write `docs/DECISIONS.md` with the defaults from Section 21.
3. Define the `SignScript` JSON Schema and generate Pydantic + TypeScript types; add contract tests.
4. Implement the Alembic migration for the Section 9 tables (at least: users, user_preferences, consents, sign_languages, signs, sign_clips, sessions, transcripts, sign_scripts, feature_flags, media_cache) with seed data for ~50 starter signs and the ASL + PSL manual alphabets (use placeholders and mark as `draft` where unvalidated).
5. Build the Phase 0 "hello avatar" page with an accessible control panel.
6. Report back with the Phase 0 summary format from Section 0, then proceed to Phase 1 without waiting.

**Begin.**
