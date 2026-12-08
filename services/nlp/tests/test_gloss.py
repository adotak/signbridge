"""Tests for the staged rule-based text -> sign gloss pipeline and VTT/SRT parser."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema

from signbridge_nlp.captions import parse_captions
from signbridge_nlp.gloss import load_translator

ROOT = Path(__file__).resolve().parents[3]
RULES_DIR = ROOT / "data" / "rules"
LEX_DIR = ROOT / "data" / "lexicon_seed"
SCHEMA = json.loads(
    (ROOT / "packages" / "sign-core" / "schema" / "signscript.schema.json").read_text("utf-8")
)


def _glosses(script_dict: dict[str, object]) -> list[str]:
    segs = script_dict["segments"]
    assert isinstance(segs, list)
    out: list[str] = []
    for seg in segs:
        for tok in seg["tokens"]:
            if tok["type"] == "sign":
                out.append(tok["gloss"])
            elif tok["type"] == "fingerspell":
                out.append(f"FS:{tok['text']}")
            else:
                out.append(f"NUM:{tok['value']}")
    return out


def test_asl_yes_no_question_time_first_and_nms() -> None:
    tr = load_translator("ASL", RULES_DIR, LEX_DIR)
    script = tr.translate("Are you coming to class tomorrow?", t_start=12.4, t_end=14.1)
    dumped = script.model_dump(mode="json", exclude_none=True)
    jsonschema.validate(dumped, SCHEMA)
    assert _glosses(dumped) == ["TOMORROW", "YOU", "COME", "CLASS"]
    seg = dumped["segments"][0]
    assert seg["sentence_type"] == "yes_no_question"
    assert any(n["track"] == "brows" and n["action"] == "raise" for n in seg["nms"])


def test_psl_sov_ordering_and_oov_fingerspelling() -> None:
    tr = load_translator("PSL", RULES_DIR, LEX_DIR)
    script = tr.translate("I like Peshawar.")
    dumped = script.model_dump(mode="json", exclude_none=True)
    jsonschema.validate(dumped, SCHEMA)
    # PSL prefers SOV: ME, FS:PESHAWAR, LIKE
    assert _glosses(dumped) == ["ME", "FS:PESHAWAR", "LIKE"]


def test_wh_question_and_negation_and_numbers() -> None:
    tr = load_translator("ASL", RULES_DIR, LEX_DIR)
    q = tr.translate("Where is the hospital?").model_dump(mode="json", exclude_none=True)
    assert _glosses(q) == ["HOSPITAL", "WHERE"]
    assert q["segments"][0]["sentence_type"] == "wh_question"
    assert any(n["action"] == "furrow" for n in q["segments"][0]["nms"])

    neg = tr.translate("I don't understand.").model_dump(mode="json", exclude_none=True)
    assert _glosses(neg) == ["ME", "UNDERSTAND", "NOT"]
    assert neg["segments"][0]["sentence_type"] == "negation"
    assert any(n["track"] == "head" and n["action"] == "shake" for n in neg["segments"][0]["nms"])

    num = tr.translate("I have 3 books.").model_dump(mode="json", exclude_none=True)
    assert _glosses(num) == ["ME", "HAVE", "NUM:3", "BOOK"]


def test_parse_vtt_and_srt() -> None:
    vtt = """WEBVTT

00:00:01.000 --> 00:00:03.500
<v Teacher>Hello everyone!

00:00:04.000 --> 00:00:06.250
Are you coming to class tomorrow?
"""
    cues = parse_captions(vtt)
    assert len(cues) == 2
    assert cues[0].speaker == "Teacher"
    assert cues[0].t_start == 1.0 and cues[0].t_end == 3.5
    assert cues[0].text == "Hello everyone!"

    srt = """1
00:00:00,500 --> 00:00:02,000
<i>Welcome</i> to SignBridge.
"""
    srt_cues = parse_captions(srt)
    assert len(srt_cues) == 1
    assert srt_cues[0].text == "Welcome to SignBridge."
    assert srt_cues[0].t_start == 0.5
