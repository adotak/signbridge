# Model Card — SignBridge Isolated Sign & Fingerspelling Landmark Classifier

- **Model ID:** `landmark-mlp@0.1.0` (fallback: `landmark-proto-stub@0.1.0`)
- **Task:** Isolated sign & manual-alphabet recognition from normalized 3D hand/pose landmarks (126 classes: 100 starter concepts + 26 Latin letters, per PSL / ASL).
- **Intended Use:** Assistive Sign → Text → Speech in Counter Mode; **not** certified for medical, legal, or emergency interpretation.
- **Privacy Design:** Accepts normalized 3D landmarks only; raw webcam video never leaves the browser.

## Training & Evaluation Data (Honest Disclosure)
- **Current status:** Trained and evaluated on a **synthetic signer-independent landmark benchmark** (`ml/training/train_landmark_mlp.py`, held-out signers 5 & 6 with scale, rotation, noise, and keypoint dropout).
- **Human Deaf-signer data:** **Not yet collected or evaluated.** Real-world accuracy on webcam video across skin tones, lighting, camera quality, and regional dialects is **not yet measured**.

## Fairness Slices (Required before production claims)
| Slice | Status |
|---|---|
| Skin tone (Fitzpatrick I–VI) | Not yet measured (requires human video collection) |
| Lighting (low light / backlight) | Not yet measured |
| Left vs right handedness | Mirror augmentation supported in `normalize_landmarks` |
| Age / gender / regional dialect | Not yet measured |

## Known Failure Modes
- Continuous co-articulated signing (CSLR) is not supported by this isolated classifier.
- Occluded hands or heavy motion blur reduce landmark quality.
- Always displays confidence + top-k alternatives + consent-gated "That's wrong" correction.
