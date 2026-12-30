# Model card: PSL isolated sign recogniser

- **Model:** `psl-templates@1.0.0`. Nearest recorded example by dynamic time warping, no trained weights.
- **Task:** One sign at a time, 707 words and 68 letter signs of Pakistan Sign Language. ASL has no recordings, so it
  only recognises signs the user taught.
- **Input:** 16 moments x 42 numbers describing where the hands are, where they point and their shape. Computed on the
  device from MediaPipe hand and body landmarks. No video leaves the browser.
- **Not for:** medical, legal or emergency interpretation, or continuous signing.

## Data

One recording per sign, by one of a few adult male signers (see `data/signs/README.md`).

## Results

See `docs/EVAL.md`. On signs cut from real sentences by the same signers: top-1 50%, top-5 69% (n = 26). **For other
signers nothing has been measured.** Expect it to be worse until the user corrects it or teaches their own signs.

| Slice | Status |
|---|---|
| Other signers, skin tone, lighting, camera angle | not measured |
| Left-handed signing | mirrored match, tested on mirrored recordings only |
| Regional variants, age, gender | not measured |

## Known problems

- Signs that differ only by face or mouth cannot be told apart; the face is not used.
- Some verb forms (jaey / aaey) and close handshapes (M/N, R/U) are confused.
- "Confidence" is the share among the shown candidates, not a measured probability.
