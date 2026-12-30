"""Tests for the staged rule-based text -> sign gloss pipeline and VTT/SRT parser."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest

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
    # PSL prefers SOV, and Peshawar has a recorded sign of its own.
    assert _glosses(dumped) == ["ME", "PESHAWAR", "LIKE"]
    assert _glosses(tr.translate("I like Swat.").model_dump(mode="json")) == [
        "ME",
        "FS:SWAT",
        "LIKE",
    ]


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


def _translate(text: str, lang: str = "PSL") -> dict[str, object]:
    dumped = (
        load_translator(lang, RULES_DIR, LEX_DIR)
        .translate(text)
        .model_dump(mode="json", exclude_none=True)
    )
    jsonschema.validate(dumped, SCHEMA)
    return dumped


@pytest.mark.parametrize(
    ("text", "glosses", "kind"),
    [
        ("مجھے ڈاکٹر کی ضرورت ہے۔", ["ME", "DOCTOR", "NEED"], "statement"),
        ("یہ دوا نہ لیں۔", ["THIS", "MEDICINE", "TAKE", "NOT"], "negation"),
        ("کیا آپ کو درد ہے؟", ["YOU", "PAIN"], "yes_no_question"),
        ("آپ کا نام کیا ہے؟", ["YOU", "NAME", "WHAT"], "wh_question"),
        ("مجھے پشاور جانا ہے", ["ME", "PESHAWAR", "GO"], "statement"),
        ("۲٫۵ دوا", ["NUM:2.5", "MEDICINE"], "statement"),
        ("جی نہیں", ["NO"], "negation"),
        ("کبھی نہیں", ["NOT"], "negation"),
    ],
)
def test_urdu_input_is_translated(text: str, glosses: list[str], kind: str) -> None:
    script = _translate(text)
    assert _glosses(script) == glosses
    assert script["segments"][0]["sentence_type"] == kind


def test_pashto_words_are_fingerspelled_not_dropped() -> None:
    assert _glosses(_translate("زه ډاکټر ته اړتیا لرم")) == [
        "FS:زه",
        "FS:ډاکټر",
        "FS:ته",
        "FS:اړتیا",
        "FS:لرم",
    ]


@pytest.mark.parametrize(
    ("text", "glosses", "kind"),
    [
        ("Do not take this medicine.", ["TAKE", "THIS", "MEDICINE", "NOT"], "negation"),
        ("I can\u2019t breathe", ["ME", "FS:BREATHE", "CAN", "NOT"], "negation"),
        ("Take 2.5 mg", ["TAKE", "NUM:2.5", "FS:MG"], "statement"),
        ("Take 1,000 mg", ["TAKE", "NUM:1000", "FS:MG"], "statement"),
        ("do you have pain", ["YOU", "PAIN", "HAVE"], "yes_no_question"),
        ("Have a seat.", ["HAVE", "FS:SEAT"], "statement"),
    ],
)
def test_negation_numbers_and_commands(text: str, glosses: list[str], kind: str) -> None:
    script = _translate(text)
    assert _glosses(script) == glosses
    assert script["segments"][0]["sentence_type"] == kind


def test_negation_stays_in_its_own_clause() -> None:
    stop = _translate("Do not stop, take the medicine.")
    assert _glosses(stop) == ["STOP", "NOT", "TAKE", "MEDICINE"]
    shakes = [n for n in stop["segments"][0]["nms"] if n["action"] == "shake"]
    assert [(n["from_token"], n["to_token"]) for n in shakes] == [(1, 1)]

    because = _translate("I did not come because I was sick.")
    assert _glosses(because) == ["ME", "COME", "NOT", "BECAUSE", "ME", "SICK"]


def _tokens(text: str) -> list[dict[str, object]]:
    segments = _translate(text)["segments"]
    assert isinstance(segments, list)
    return [t for seg in segments for t in seg["tokens"]]


def test_recorded_signs_carry_their_clip_and_others_do_not() -> None:
    doctor, water = _tokens("doctor water")
    assert doctor["clip_id"] == "pk-hfad-1_doctor(physician)"
    assert isinstance(doctor["duration_ms"], int) and doctor["duration_ms"] > 300
    # No recording exists, so the avatar must spell it rather than invent a sign.
    assert water["gloss"] == "WATER" and "clip_id" not in water


def test_every_clip_in_the_lexicon_exists_in_the_motion_pack() -> None:
    index = json.loads((ROOT / "data/signs/psl.index.json").read_text("utf-8"))
    signs = json.loads((LEX_DIR / "signs_psl.json").read_text("utf-8"))["signs"]
    clips = [s["clip_id"] for s in signs if s.get("clip_id")]
    assert len(clips) > 700
    assert set(clips) <= set(index["clips"])


def test_words_are_not_paired_with_a_sign_of_another_meaning() -> None:
    assert _tokens("bad")[0].get("clip_id") is None  # not "poverty"
    assert _tokens("I sleep")[1].get("clip_id") is None  # not "relax"
    assert _tokens("the train")[0]["clip_id"] == "pk-hfad-1_train(vehicle)"
    assert _tokens("close the door")[0]["clip_id"] == "pk-hfad-1_shut"


def test_multi_word_signs_are_kept_together() -> None:
    assert _glosses(_translate("Where is the railway station?")) == ["RAILWAY-STATION", "WHERE"]


@pytest.mark.parametrize(
    ("roman", "urdu"),
    [
        ("aap ka naam kya hai", "آپ کا نام کیا ہے"),
        ("mujhe madad chahiye", "مجھے مدد چاہیے"),
        ("kya aap ko dard hai?", "کیا آپ کو درد ہے؟"),
        ("main lahore ja raha hoon", "میں لاہور جا رہا ہوں"),
    ],
)
def test_roman_urdu_reads_like_urdu(roman: str, urdu: str) -> None:
    tr = load_translator("PSL", RULES_DIR, LEX_DIR)
    got = _glosses(tr.translate(roman, source_lang="auto").model_dump(mode="json"))
    assert got == _glosses(tr.translate(urdu, source_lang="ur").model_dump(mode="json"))


@pytest.mark.parametrize(
    "text", ["We are going to the market", "Is he here?", "I do like tea", "The bus is on the road"]
)
def test_english_is_not_mistaken_for_roman_urdu(text: str) -> None:
    tr = load_translator("PSL", RULES_DIR, LEX_DIR)
    auto = tr.translate(text, source_lang="auto").model_dump(mode="json")
    assert _glosses(auto) == _glosses(tr.translate(text, source_lang="en").model_dump(mode="json"))
