# Recorded signs

Motion of 775 Pakistan Sign Language signs, used by the avatar, the dictionary and the camera recogniser.

| File | What it is |
|---|---|
| `psl.motion.bin`, `psl.index.json` | Avatar motion at 25 frames per second (as recorded): arms, hands, head, turn of the upper body and face, plus the letters and numbers used for spelling |
| `psl.templates.bin`, `psl.templates.json` | One 16 × 42 descriptor per sign that the recogniser compares with |
| `psl.clips.json` | English and Urdu words, category and length of each sign |
| `categories.json` | Dictionary categories (written for SignBridge) |

## Source and licence

[sign-language-translator/sign-language-datasets](https://github.com/sign-language-translator/sign-language-datasets),
**CC BY 4.0**. Signs taught at the Hamza Foundation Academy for the Deaf, Lahore. Changed here: landmarks were
converted to joint rotations, trimmed and smoothed, and hands the source's tracking had missed were tracked again from its videos, together with the
signers' expressions. Keep this credit wherever the data is used.

The videos aren't stored in this repository. The dictionary's "See the real signer" button plays them from the
dataset's GitHub release.

## Rebuild

```bash
git clone --depth 1 https://github.com/sign-language-translator/sign-language-datasets ../sign-language-datasets
# Download and unzip these two files from the dataset's v0.0.4 release into ../landmarks/image and ../landmarks/world:
#   pk-hfad-1.landmarks-mediapipe-image-csv.zip
#   pk-hfad-1.landmarks-mediapipe-world-csv.zip
pnpm -r --filter './packages/*' build
# Optional second tracking pass (about 20 minutes): fills in missed hands and adds faces. Needs the dataset's videos.
python data/signs/retrack.py ../videos ../landmarks/image ../tracks --hand hand_landmarker.task \
  --face face_mesh_solution_packed_assets.data
node data/signs/build.mjs ../sign-language-datasets ../landmarks/image ../landmarks/world ../tracks
uv run python data/lexicon_seed/build_seed.py
```

## Known gaps

- Many everyday words have no recording, among them hello, thank you, yes, water, eat, sleep and where. They are
  spelled until someone records them (see **Teach a sign** in the app).
- `0` uses the letter O handshape: the source has no zero.
- "Hour" is in the source's word list, but no landmarks were published for it.
- One recording per sign, by one of a few adult male signers. Regional variants are not covered.
- The word lists come from the dataset, and no Deaf reviewer has checked how SignBridge pairs them with words.
