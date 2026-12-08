from __future__ import annotations

from pathlib import Path

from signbridge_recognition import (
    PrototypeLandmarkRecognizer,
    gloss_to_sentence,
    levenshtein_ler,
    load_starter_vocab,
    normalize_landmarks,
)

LEX_DIR = Path(__file__).resolve().parents[3] / "data" / "lexicon_seed"


def test_landmark_normalization_is_translation_and_scale_invariant() -> None:
    base = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.5, 0.5, 0.0]]
    shifted_scaled = [[10.0, -4.0, 2.0], [14.0, -4.0, 2.0], [12.0, -2.0, 2.0]]
    n1 = normalize_landmarks(base)
    n2 = normalize_landmarks(shifted_scaled)
    assert ((n1 - n2) ** 2).sum() < 1e-6


def test_recognizer_predicts_prototype_under_150ms() -> None:
    vocab = load_starter_vocab(LEX_DIR, "PSL", limit=250)
    assert len(vocab) >= 100
    rec = PrototypeLandmarkRecognizer(vocab=vocab)
    frame = rec.prototype_frame_for("HOSPITAL")
    res = rec.predict([frame, frame], sign_language="PSL", top_k=5)
    assert res.predicted_gloss == "HOSPITAL"
    assert len(res.top_k) == 5
    assert res.latency_ms < 150.0


def test_gloss_to_sentence_merges_fingerspelling_and_guards_content() -> None:
    assert gloss_to_sentence(["ME", "GO", "HOSPITAL"]) == "I go hospital."
    assert gloss_to_sentence(["FS-A", "FS-L", "FS-I", "WHERE"]) == "Ali where?"
    assert gloss_to_sentence(["HELP", "DOCTOR"], target_lang="ur") == "مدد چاہیے ڈاکٹر"
    assert levenshtein_ler("ALI", "ALI") == 0.0
    assert levenshtein_ler("ALA", "ALI") > 0.0
