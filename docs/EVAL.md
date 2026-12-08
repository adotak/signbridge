# Evaluation report

| Area | Metric | Value |
|---|---|---|
| STT | WER (en / ur / ps) | not yet measured (Phase 1) |
| Text→gloss | BLEU / chrF, lexicon hit-rate, OOV→fingerspell rate | not yet measured (Phase 1) |
| Avatar | Deaf-signer comprehension %, naturalness 1–5 | not yet measured — placeholder avatar only |
| Avatar | Triangle budget (≤ 30k) | placeholder avatar: checked by `packages/avatar/test/rig.test.ts` |
| Sign recognition (synthetic signer-independent benchmark) | 126 classes (100 starter concepts + 26 Latin letters), held-out signers 5 & 6 (`ml/training/train_landmark_mlp.py`) | **PSL & ASL: top-1 = 96.83% (1008 samples), top-5 = 100.0%, avg inference = 0.0027 ms/step**. Top confusions: `NOT↔BUT (6)`, `FROM↔THIS (6)`, `FS-W↔WIFE (6)`. **Human Deaf-signer video accuracy: not yet measured** |
| End-to-end (relay + text→gloss) | 50 concurrent rooms / 100 WS clients (`tests/load/ws_50_rooms.py`, Windows local uvicorn) | **p50 = 8.19 ms, p95 = 38.62 ms, max = 41.46 ms** (wall 0.456 s; excludes STT audio capture) |
