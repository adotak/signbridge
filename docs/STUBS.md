# Stubs and mocks (honest list)

Every stub in code is marked with `STUB:` and listed here. Nothing below should be presented to users
as real capability.

| # | Where | What is stubbed | Real implementation planned |
|---|---|---|---|
| S1 | `packages/avatar/src/placeholder.ts` | Procedural avatar with simple brows and mouth; no full facial expression, which carries grammar in sign languages | Open-licensed VRM via `@pixiv/three-vrm`, same bone names |
| S3 | `data/lexicon_seed/*.json` | All entries are `draft`. PSL: 723 entries play a real recording, but no Deaf reviewer has checked the pairing of words and recordings; 98 everyday concepts have no recording and are spelled. ASL: no recordings at all | Deaf-reviewed lexicon; recordings for the missing words; a licensed ASL source |
| S4 | `data/lexicon_seed/build_seed.py` (`URDU`) | The list of PSL Urdu manual-alphabet letters is a placeholder — which letters have distinct PSL handshapes must be confirmed by Deaf reviewers | Reviewer-validated alphabet |
| S5 | `apps/web/messages/ur.json`, `ps.json` | Urdu/Pashto UI strings are machine-drafted, not yet reviewed by native speakers | Native-speaker + Deaf-community review |
| S6 | `DELETE /v1/me` | Soft-delete + immediate removal of prefs/consents; scheduled hard-delete job not yet built | Phase 6 worker |
| S7 | Redis, MinIO | Started by Docker Compose but not used by any code yet | Phase 2/3 (cache, clip storage) |
| S8 | `services/nlp/src/signbridge_nlp/gloss.py` (`LearnedTranslatorStub`) | Delegates to the rule-based baseline until a trained text→gloss model exists | Phase 6 fine-tuned seq2seq/LLM |
| S9 | `services/stt/src/signbridge_stt/__init__.py` (`StubTranscriber`) | Used when `faster-whisper` is not installed; returns empty transcript rather than faking text | Install optional `[whisper]` extra or GPU worker |
| S10 | `packages/avatar/src/alphabet.ts` | ASL letters and digits are handshapes written from the standard chart, not recordings. J and Z do not move | Recorded, Deaf-reviewed ASL alphabet |
| S11 | `services/api/.../routes_phase1.py` (`_MEDIA_JOBS`) | Media job results stored in memory (fingerprints persisted in `media_cache`) | Phase 3 Redis + S3/MinIO job store |
| S12 | `services/api/src/signbridge_api/ws.py` (`ws_transcribe_and_sign`) | Live audio WebSocket frames return an honest `degraded` notice (`stt_mode: "stub"`) while caption frames translate to `SignScript` in real time | Attach streaming `faster-whisper` / Silero VAD worker |
| S13 | `apps/extension/src/shared/translate.ts` (`offlineTextToSignScript`), `apps/web/src/lib/signData.ts` (`translateLocally`) | Word-by-word fallbacks for when the API is unreachable. The web one finds recorded signs; the extension one spells. Neither changes word order | On-device rule pack |
| S14 | `apps/web/src/components/CallRoom.tsx` (Web Speech API + typed turn fallback) | Browser `SpeechRecognition` / typed speech turns used when LiveKit SFU + server-side Whisper tap aren't running | LiveKit SFU audio tap -> `services/stt` streaming Whisper |
| S15 | `packages/recognition`, `services/recognition` | Compares a sign with **one** recording of **one** signer. Accuracy for other people has not been measured. Signs must be made one at a time | Recordings from many Deaf signers, then a trained model |
| S16 | `services/tts` (`StubTTSAdapter`) | Returns `mode: "browser_speech_api"` with `(text, voice, rate)` hash cache key rather than server WAV audio | Piper / Coqui XTTS / MMS-TTS for Urdu & Pashto |
| S17 | `data/rules/source_ur.yaml` | Machine-drafted Urdu → lexicon word list (roughly 140 common words). Other Urdu words, and all Pashto words, are fingerspelled | Native Urdu/Pashto speaker + Deaf PSL reviewer validation |
| S18 | `services/api/.../calls.py` (`_ROOMS`), `routes_phase6.py` (`_PROPOSALS`, `_VOTES`, `_DEV_KEYS`) | Call rooms, sign proposals, votes and developer keys are held in memory: lost on restart, and not shared between replicas. Votes are limited to one per account, but guest accounts are free to create | Redis for rooms; Postgres tables for the rest; voting for signed-in users only |
| S19 | `data/rules/source_roman_ur.yaml` | Roman Urdu spellings of about 180 common words, written without a native-speaker review. Unknown words are spelled | Native-speaker review; larger list |
| S20 | `packages/recognition/src/sentence.ts` | Recognised signs are joined word by word ("I doctor need."), apart from a few fixed questions | PSL → English/Urdu sentence model checked by signers |
