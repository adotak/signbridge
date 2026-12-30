from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from signbridge_recognition import (
    DESCRIPTOR_LENGTH,
    TemplateRecognizer,
    gloss_to_sentence,
    levenshtein_ler,
    mirror,
)

ROOT = Path(__file__).resolve().parents[3]
PARITY = json.loads((ROOT / "packages/recognition/test/fixtures/parity.json").read_text("utf-8"))


@pytest.fixture(scope="module")
def psl() -> TemplateRecognizer:
    return TemplateRecognizer.load("PSL", ROOT / "data/signs", ROOT / "data/lexicon_seed")


@pytest.mark.parametrize("case", PARITY["cases"], ids=lambda c: c["name"])
def test_matches_the_typescript_recognizer(psl: TemplateRecognizer, case: dict) -> None:
    res = psl.predict(case["descriptor"], top_k=5)
    assert res.accepted is case["accepted"]
    got = [p.distance for p in res.top_k]
    assert got == pytest.approx([m["distance"] for m in case["matches"]], abs=1e-3)


def test_every_recording_recognizes_itself(psl: TemplateRecognizer) -> None:
    for i in range(0, len(psl.glosses), 40):
        res = psl.predict(psl.templates[i].tolist())
        assert res.predicted_gloss == psl.glosses[i]
        assert res.top_k[0].distance < 1e-4


def test_left_handed_signing_is_understood(psl: TemplateRecognizer) -> None:
    i = psl.glosses.index("WORK")
    assert psl.predict(mirror(psl.templates[i]).tolist()).predicted_gloss == "WORK"


def test_bad_descriptors_are_rejected(psl: TemplateRecognizer) -> None:
    for bad in ([], [0.0] * 5, [float("nan")] * DESCRIPTOR_LENGTH):
        with pytest.raises(ValueError):
            psl.predict(bad)
    assert np.isfinite(psl.templates).all()


def test_gloss_to_sentence_merges_fingerspelling_and_guards_content() -> None:
    assert gloss_to_sentence(["ME", "GO", "HOSPITAL"]) == "I go hospital."
    assert gloss_to_sentence(["FS-A", "FS-L", "FS-I", "WHERE"]) == "Ali where?"
    assert gloss_to_sentence(["HELP", "DOCTOR"], target_lang="ur") == "مدد چاہیے ڈاکٹر"
    assert levenshtein_ler("ALI", "ALI") == 0.0
    assert levenshtein_ler("ALA", "ALI") > 0.0
