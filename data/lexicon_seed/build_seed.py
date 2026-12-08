"""One-off generator for the starter lexicon seed files (kept for reproducibility).

Run: python data/lexicon_seed/build_seed.py

IMPORTANT: every entry is `draft`. These are concept placeholders (gloss + lemma + category),
NOT validated sign descriptions. Phonological fields (handshape, location, movement, orientation)
are intentionally left empty until Deaf reviewers supply/validate them (Section 8.6).
"""

from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).parent

# (gloss, lemma, pos, category, synonyms)
CONCEPTS: list[tuple[str, str, str, str, list[str]]] = [
    ("HELLO", "hello", "INTJ", "greetings", ["hi", "hey", "salam"]),
    ("GOODBYE", "goodbye", "INTJ", "greetings", ["bye"]),
    ("THANK-YOU", "thank", "INTJ", "greetings", ["thanks", "shukriya"]),
    ("PLEASE", "please", "INTJ", "greetings", []),
    ("SORRY", "sorry", "INTJ", "greetings", ["apologize"]),
    ("YES", "yes", "INTJ", "basics", ["yeah"]),
    ("NO", "no", "INTJ", "basics", ["nope"]),
    ("NOT", "not", "PART", "basics", ["never"]),
    ("ME", "i", "PRON", "pronouns", ["me", "my", "mine", "myself"]),
    ("YOU", "you", "PRON", "pronouns", ["your", "yours", "yourself"]),
    ("HE-SHE", "he", "PRON", "pronouns", ["she", "him", "her", "it", "they", "them"]),
    ("WE", "we", "PRON", "pronouns", ["us", "our"]),
    ("MOTHER", "mother", "NOUN", "family", ["mom", "mum", "ammi"]),
    ("FATHER", "father", "NOUN", "family", ["dad", "abbu"]),
    ("BROTHER", "brother", "NOUN", "family", []),
    ("SISTER", "sister", "NOUN", "family", []),
    ("FAMILY", "family", "NOUN", "family", []),
    ("FRIEND", "friend", "NOUN", "family", []),
    ("TEACHER", "teacher", "NOUN", "school", []),
    ("STUDENT", "student", "NOUN", "school", ["pupil"]),
    ("SCHOOL", "school", "NOUN", "school", []),
    ("CLASS", "class", "NOUN", "school", ["lecture", "lesson"]),
    ("BOOK", "book", "NOUN", "school", []),
    ("LEARN", "learn", "VERB", "school", ["study"]),
    ("TODAY", "today", "ADV", "time", []),
    ("TOMORROW", "tomorrow", "ADV", "time", []),
    ("YESTERDAY", "yesterday", "ADV", "time", []),
    ("NOW", "now", "ADV", "time", []),
    ("TIME", "time", "NOUN", "time", []),
    ("DAY", "day", "NOUN", "time", []),
    ("GO", "go", "VERB", "verbs", ["leave"]),
    ("COME", "come", "VERB", "verbs", ["arrive"]),
    ("EAT", "eat", "VERB", "verbs", ["food"]),
    ("DRINK", "drink", "VERB", "verbs", []),
    ("WANT", "want", "VERB", "verbs", ["wish"]),
    ("NEED", "need", "VERB", "verbs", ["must"]),
    ("HAVE", "have", "VERB", "verbs", ["own", "got"]),
    ("LIKE", "like", "VERB", "verbs", ["enjoy"]),
    ("KNOW", "know", "VERB", "verbs", []),
    ("UNDERSTAND", "understand", "VERB", "verbs", []),
    ("HELP", "help", "VERB", "verbs", ["assist"]),
    ("WORK", "work", "VERB", "verbs", ["job"]),
    ("WHAT", "what", "PRON", "questions", []),
    ("WHERE", "where", "ADV", "questions", []),
    ("WHO", "who", "PRON", "questions", []),
    ("WHEN", "when", "ADV", "questions", []),
    ("WHY", "why", "ADV", "questions", []),
    ("HOW", "how", "ADV", "questions", []),
    ("HOME", "home", "NOUN", "places", ["house"]),
    ("HOSPITAL", "hospital", "NOUN", "places", ["clinic"]),
    ("DEAF", "deaf", "ADJ", "community", []),
    ("HEARING", "hearing", "ADJ", "community", []),
    ("SIGN", "sign", "VERB", "community", ["signing"]),
    ("NAME", "name", "NOUN", "basics", []),
    ("GOOD", "good", "ADJ", "descriptions", ["fine", "great", "well"]),
    ("BAD", "bad", "ADJ", "descriptions", []),
    ("HAPPY", "happy", "ADJ", "feelings", ["glad"]),
    ("SAD", "sad", "ADJ", "feelings", ["unhappy"]),
    ("EMERGENCY", "emergency", "NOUN", "emergency", []),
    ("DOCTOR", "doctor", "NOUN", "emergency", []),
]

LATIN = [chr(c) for c in range(ord("A"), ord("Z") + 1)]
# Urdu alphabet letters used by PSL's Urdu manual alphabet (placeholder list; needs Deaf review
# of which letters have distinct handshapes in PSL).
URDU = list("ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنوہھءیے")


def build(lang: str) -> dict[str, object]:
    prefix = lang.lower()
    signs: list[dict[str, object]] = []
    for i, (gloss, lemma, pos, cat, syn) in enumerate(CONCEPTS, start=1):
        signs.append(
            {
                "id": f"{prefix}_{i:05d}",
                "gloss": gloss,
                "lemma": lemma,
                "pos": pos,
                "category": cat,
                "synonyms": syn,
                "definition": None,
                "status": "draft",
            }
        )
    for ch in LATIN:
        signs.append(
            {
                "id": f"{prefix}_fs_{ch}",
                "gloss": f"FS-{ch}",
                "lemma": ch.lower(),
                "pos": "LETTER",
                "category": "alphabet_latin",
                "synonyms": [],
                "definition": f"Manual alphabet letter {ch}",
                "status": "draft",
            }
        )
    if lang == "PSL":
        for n, ch in enumerate(URDU, start=1):
            signs.append(
                {
                    "id": f"psl_fs_ur_{n:02d}",
                    "gloss": f"FS-UR-{n:02d}",
                    "lemma": ch,
                    "pos": "LETTER",
                    "category": "alphabet_urdu",
                    "synonyms": [],
                    "definition": f"PSL Urdu manual alphabet letter {ch}",
                    "status": "draft",
                }
            )
    return {
        "sign_language": lang,
        "source": "SignBridge starter concept list (unvalidated placeholders)",
        "license": "Apache-2.0 (metadata only; no sign media)",
        "signs": signs,
    }


if __name__ == "__main__":
    for lang in ("ASL", "PSL"):
        out = HERE / f"signs_{lang.lower()}.json"
        out.write_text(json.dumps(build(lang), ensure_ascii=False, indent=1) + "\n", "utf-8")
        print(f"wrote {out}")
