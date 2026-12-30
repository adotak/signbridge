# Evaluation report

| Area | Metric | Value |
|---|---|---|
| STT | WER (en / ur / ps) | not yet measured (Phase 1) |
| Text→gloss | BLEU / chrF, lexicon hit-rate, OOV→fingerspell rate | not yet measured (Phase 1) |
| Avatar | Deaf-signer comprehension %, naturalness 1–5 | not yet measured |
| Avatar | Triangle budget (≤ 30k) | simple figure: checked by `packages/avatar/test/rig.test.ts`. The realistic signers have about 31,000 (ADR-0022) |
| Avatar | Raised-hand frames with a tracked hand | 70.4% in the dataset, **76.6%** after the second tracking pass (n = 50,361). Gaps are bridged by interpolation |
| Avatar | Picture | at least 720 lines, checked in a browser by `apps/web/e2e/translator.spec.ts`. Frame rate on real phones and laptops not yet measured |
| Sign recognition, PSL, held-out signs (same signers as the templates) | 26 signs cut out of 10 sentence recordings that are not used as templates, against 707 words (68 letters for letters) | **top-1 50.0%, top-5 69.2%**. Accepted without asking: 11 of 26, of which 3 were wrong |
| Sign recognition, PSL, simulated signers (stress test) | Dictionary recordings with changed hand angle, place, size, speed, finger shape and dropped frames; n = 142 words, 68 letters | words: top-1 94.4%, top-5 99.3%; letters: top-1 98.5%. At 1.5x distortion: words 81.7% / 92.3%, letters 77.9% / 94.1% |
| Signing without pauses | The same 10 sentences, decoded whole (`ml/eval/continuous.mjs`) | **word error rate 69% at best**. Not offered in the app |
| Sign recognition, **other people** | Real Deaf signers on webcams | **not yet measured. This is the number that matters most** |
| End-to-end (relay + text→gloss) | 50 concurrent rooms / 100 WS clients (`tests/load/ws_50_rooms.py`, Windows local uvicorn) | **p50 = 8.19 ms, p95 = 38.62 ms, max = 41.46 ms** (wall 0.456 s; excludes STT audio capture) |

Reproduce the sign recognition rows with `node ml/eval/evaluate.mjs <dataset-repo> <image-landmarks> <world-landmarks>`
(downloads: `data/signs/README.md`). The held-out signs were cut where they best fit the expected sign, which helps the
recogniser a little; in the app the pause between signs does that job.

**What did not help.** Using the second tracking pass for recognition as well was tried in seven combinations of old and
new tracks. Of the 26 held-out signs, 13 came first with the dataset's own tracks and 9 to 12 with any that included the
new ones. The difference is within chance for 26 signs, but there was no gain, so recognition still uses the original tracks.
What is needed is recordings of more people (`/collect`, `ml/train/train.mjs`).
