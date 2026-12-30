# Data licenses

Before any dataset is downloaded or used for training, add a row here
with its license, verified URL, consent basis and restrictions. Do not use data whose license forbids it.

| Dataset | Used for | License | Verified on | Consent / restrictions | Status |
|---|---|---|---|---|---|
| SignBridge starter concept list (`data/lexicon_seed`) | Lexicon placeholders (gloss/lemma only, no media) | Apache-2.0 (own work) | 2026-12-07 | none — no human data | in use |
| [sign-language-datasets](https://github.com/sign-language-translator/sign-language-datasets) `pk-hfad-1` (landmarks v0.0.4, videos v0.0.2, word mapping) | Avatar motion, recogniser templates, PSL words in English and Urdu (`data/signs`, `data/lexicon_seed/signs_psl.json`) | CC BY 4.0 | 2026-12-30 | Published by the dataset authors from Hamza Foundation Academy for the Deaf, Lahore. Attribution is shown in the app and in `data/signs/README.md`. The signer's own consent terms are not documented by the source: ask the authors before a public launch | in use |
| MediaPipe Hand and Pose Landmarker models | Tracking hands and body in the browser | Apache-2.0 | 2026-12-30 | Downloaded from Google by the browser on first use, not stored in the repo | in use |
| [MakeHuman](https://github.com/makehumancommunity/makehuman) mesh, rig, face shapes, eyes; skins, hair and clothes repackaged in npm `ara3d-data` 1.4.0 | The realistic signers (`data/avatar/*.glb`) | CC0-1.0 | 2026-12-30 | Not real people. Made by Data Collection AB, Joel Palmius, Jonas Hauquier and MakeHuman contributors; no credit required, given anyway | in use |
| Google Face Mesh model (npm `@mediapipe/face_mesh`) | Measuring the recorded signers' expressions once, while building `data/signs` | Apache-2.0 | 2026-12-30 | Not shipped with the app | in use |
| Recordings made on `/collect` | Better recognition and new signs | Decided by each signer's consent form | — | Adults only. Kept outside the repository. `train.mjs --public` uses only people who agreed to open sharing | none yet |

Looked at and not used: the ASL fingerspelling poses in `ZurichNLP/spoken-to-signed-translation`. The code is MIT, but
the file names suggest the poses come from SpreadTheSign, whose terms for this use are unclear.

Candidates to evaluate (Section 8.1): WLASL, MS-ASL, ASL Citizen, How2Sign, YouTube-ASL, PHOENIX-2014T,
Kaggle PSL sets, Common Voice (ur/en/ps), FLEURS, ESC-50, UrbanSound8K, AudioSet ontology, ASLG-PC12.
