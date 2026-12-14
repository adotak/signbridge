# Stubs and mocks (honest list)

Every stub in code is marked with `STUB:` and listed here. Nothing below should be presented to users
as real capability.

| # | Where | What is stubbed | Real implementation planned |
|---|---|---|---|
| S1 | `packages/avatar/src/placeholder.ts` | Procedural low-poly avatar (capsules, box brows/mouth) instead of a VRM with ARKit-52 blendshapes | Phase 1: open-licensed VRM via `@pixiv/three-vrm`, same bone names |
| S3 | `data/lexicon_seed/*.json` | 60 concept placeholders + manual-alphabet letters per language, all `draft`; **no phonological data, no motion clips** | Deaf-reviewed lexicon + motion clips (Phase 1, Phase 6) |
| S4 | `data/lexicon_seed/build_seed.py` (`URDU`) | The list of PSL Urdu manual-alphabet letters is a placeholder — which letters have distinct PSL handshapes must be confirmed by Deaf reviewers | Reviewer-validated alphabet |
| S5 | `apps/web/messages/ur.json`, `ps.json` | Urdu/Pashto UI strings are machine-drafted, not yet reviewed by native speakers | Native-speaker + Deaf-community review |
| S6 | `DELETE /v1/me` | Soft-delete + immediate removal of prefs/consents; scheduled hard-delete job not yet built | Phase 6 worker |
| S7 | Redis, MinIO | Started by Docker Compose but not used by any code yet | Phase 2/3 (cache, clip storage) |
| S8 | `services/nlp/src/signbridge_nlp/gloss.py` (`LearnedTranslatorStub`) | Delegates to the rule-based baseline until a trained text→gloss model exists | Phase 6 fine-tuned seq2seq/LLM |
| S9 | `services/stt/src/signbridge_stt/__init__.py` (`StubTranscriber`) | Used when `faster-whisper` is not installed; returns empty transcript rather than faking text | Install optional `[whisper]` extra or GPU worker |
| S10 | `packages/avatar/src/player.ts` (`LexiconMotionGenerator`, `NeuralMotionGeneratorStub`) | Deterministic procedural signing-space poses & manual-alphabet finger curls; not mocap/Deaf-validated clips | Mocap / Deaf-reviewed keyframed clips + optional neural generator |
| S11 | `services/api/.../routes_phase1.py` (`_MEDIA_JOBS`) | Media job results stored in memory (fingerprints persisted in `media_cache`) | Phase 3 Redis + S3/MinIO job store |
| S12 | `services/api/src/signbridge_api/ws.py` (`ws_transcribe_and_sign`) | Live audio WebSocket frames return an honest `degraded` notice (`stt_mode: "stub"`) while caption frames translate to `SignScript` in real time | Attach streaming `faster-whisper` / Silero VAD worker |
| S13 | `apps/extension/src/shared/translate.ts` (`offlineTextToSignScript`) | Lightweight local fallback when API is unreachable or Private Mode is enabled | On-device quantized rule/ML gloss pack |
| S14 | `apps/web/src/components/CallRoom.tsx` (Web Speech API + typed turn fallback) | Browser `SpeechRecognition` / typed speech turns used when LiveKit SFU + server-side Whisper tap aren't running | LiveKit SFU audio tap -> `services/stt` streaming Whisper |
| S15 | `services/recognition` + `ml/artifacts/*.npz` | Landmark classifier trained on a **synthetic signer-independent benchmark** (not real Deaf-signer videos) | Phase 6 data collection with Deaf signers + BiLSTM/Transformer ONNX model |
| S16 | `services/tts` (`StubTTSAdapter`) | Returns `mode: "browser_speech_api"` with `(text, voice, rate)` hash cache key rather than server WAV audio | Piper / Coqui XTTS / MMS-TTS for Urdu & Pashto |
| S17 | `data/rules/source_ur.yaml` | Machine-drafted Urdu → lexicon word list (roughly 140 common words). Other Urdu words, and all Pashto words, are fingerspelled | Native Urdu/Pashto speaker + Deaf PSL reviewer validation |
| S18 | `services/api/.../calls.py` (`_ROOMS`), `routes_phase6.py` (`_PROPOSALS`, `_VOTES`, `_DEV_KEYS`) | Call rooms, sign proposals, votes and developer keys are held in memory: lost on restart, and not shared between replicas. Votes are limited to one per account, but guest accounts are free to create | Redis for rooms; Postgres tables for the rest; voting for signed-in users only |
