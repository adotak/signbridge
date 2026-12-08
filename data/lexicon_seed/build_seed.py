"""Generator for the starter lexicon seed files (~200 concepts + manual alphabets).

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
    # Greetings & politeness
    ("HELLO", "hello", "INTJ", "greetings", ["hi", "hey", "salam", "assalam"]),
    ("GOODBYE", "goodbye", "INTJ", "greetings", ["bye", "farewell"]),
    ("THANK-YOU", "thank", "INTJ", "greetings", ["thanks", "shukriya"]),
    ("PLEASE", "please", "INTJ", "greetings", ["kindly"]),
    ("SORRY", "sorry", "INTJ", "greetings", ["apologize", "apologies"]),
    ("EXCUSE-ME", "excuse", "INTJ", "greetings", ["pardon"]),
    ("WELCOME", "welcome", "INTJ", "greetings", []),
    ("GOOD-MORNING", "good-morning", "INTJ", "greetings", []),
    ("GOOD-NIGHT", "good-night", "INTJ", "greetings", []),
    ("CONGRATULATIONS", "congratulate", "INTJ", "greetings", ["congrats"]),
    # Basics & discourse
    ("YES", "yes", "INTJ", "basics", ["yeah", "yep", "ok", "okay"]),
    ("NO", "no", "INTJ", "basics", ["nope"]),
    ("NOT", "not", "PART", "basics", ["never", "none"]),
    ("MAYBE", "maybe", "ADV", "basics", ["perhaps", "possibly"]),
    ("NAME", "name", "NOUN", "basics", ["called"]),
    ("WORD", "word", "NOUN", "basics", ["term"]),
    ("LANGUAGE", "language", "NOUN", "basics", []),
    ("QUESTION", "question", "NOUN", "basics", []),
    ("ANSWER", "answer", "NOUN", "basics", ["reply"]),
    ("EXAMPLE", "example", "NOUN", "basics", []),
    ("PROBLEM", "problem", "NOUN", "basics", ["issue"]),
    ("IDEA", "idea", "NOUN", "basics", []),
    ("THING", "thing", "NOUN", "basics", ["item", "object"]),
    ("ALL", "all", "DET", "basics", ["every", "everyone", "everything"]),
    ("SOME", "some", "DET", "basics", []),
    ("MORE", "more", "ADV", "basics", ["extra"]),
    ("AGAIN", "again", "ADV", "basics", ["repeat"]),
    ("ALSO", "also", "ADV", "basics", ["too"]),
    ("VERY", "very", "ADV", "basics", ["really"]),
    ("ONLY", "only", "ADV", "basics", ["just"]),
    ("BECAUSE", "because", "CONJ", "basics", ["since"]),
    ("IF", "if", "CONJ", "basics", []),
    ("BUT", "but", "CONJ", "basics", ["however"]),
    ("AND", "and", "CONJ", "basics", []),
    ("OR", "or", "CONJ", "basics", []),
    ("WITH", "with", "ADP", "basics", ["together"]),
    ("WITHOUT", "without", "ADP", "basics", []),
    ("FOR", "for", "ADP", "basics", []),
    ("FROM", "from", "ADP", "basics", []),
    ("IN", "in", "ADP", "basics", ["inside"]),
    ("ON", "on", "ADP", "basics", []),
    ("HERE", "here", "ADV", "basics", []),
    ("THERE", "there", "ADV", "basics", []),
    # Pronouns
    ("ME", "i", "PRON", "pronouns", ["me", "my", "mine", "myself"]),
    ("YOU", "you", "PRON", "pronouns", ["your", "yours", "yourself"]),
    (
        "HE-SHE",
        "he",
        "PRON",
        "pronouns",
        ["she", "him", "her", "his", "hers", "it", "they", "them", "their"],
    ),
    ("WE", "we", "PRON", "pronouns", ["us", "our", "ours"]),
    ("THIS", "this", "PRON", "pronouns", ["these"]),
    ("THAT", "that", "PRON", "pronouns", ["those"]),
    # Family & people
    ("MOTHER", "mother", "NOUN", "family", ["mom", "mum", "ammi"]),
    ("FATHER", "father", "NOUN", "family", ["dad", "abbu"]),
    ("BROTHER", "brother", "NOUN", "family", []),
    ("SISTER", "sister", "NOUN", "family", []),
    ("FAMILY", "family", "NOUN", "family", []),
    ("FRIEND", "friend", "NOUN", "family", ["buddy"]),
    ("CHILD", "child", "NOUN", "family", ["kid", "children"]),
    ("BABY", "baby", "NOUN", "family", ["infant"]),
    ("SON", "son", "NOUN", "family", []),
    ("DAUGHTER", "daughter", "NOUN", "family", []),
    ("HUSBAND", "husband", "NOUN", "family", []),
    ("WIFE", "wife", "NOUN", "family", []),
    ("GRANDMOTHER", "grandmother", "NOUN", "family", ["grandma"]),
    ("GRANDFATHER", "grandfather", "NOUN", "family", ["grandpa"]),
    ("PERSON", "person", "NOUN", "family", ["people", "human"]),
    ("MAN", "man", "NOUN", "family", ["men"]),
    ("WOMAN", "woman", "NOUN", "family", ["women"]),
    ("BOY", "boy", "NOUN", "family", []),
    ("GIRL", "girl", "NOUN", "family", []),
    # School & education
    ("TEACHER", "teacher", "NOUN", "school", ["professor", "instructor"]),
    ("STUDENT", "student", "NOUN", "school", ["pupil", "learner"]),
    ("SCHOOL", "school", "NOUN", "school", []),
    ("UNIVERSITY", "university", "NOUN", "school", ["college"]),
    ("CLASS", "class", "NOUN", "school", ["lecture", "lesson", "course"]),
    ("BOOK", "book", "NOUN", "school", []),
    ("PAPER", "paper", "NOUN", "school", ["page"]),
    ("PEN", "pen", "NOUN", "school", ["pencil"]),
    ("TEST", "test", "NOUN", "school", ["exam", "quiz"]),
    ("HOMEWORK", "homework", "NOUN", "school", ["assignment"]),
    ("SCIENCE", "science", "NOUN", "school", []),
    ("MATH", "math", "NOUN", "school", ["mathematics"]),
    ("HISTORY", "history", "NOUN", "school", []),
    ("COMPUTER", "computer", "NOUN", "school", ["laptop"]),
    ("LEARN", "learn", "VERB", "school", ["study"]),
    ("TEACH", "teach", "VERB", "school", ["explain"]),
    ("PRACTICE", "practice", "VERB", "school", ["train"]),
    # Time
    ("TODAY", "today", "ADV", "time", []),
    ("TOMORROW", "tomorrow", "ADV", "time", []),
    ("YESTERDAY", "yesterday", "ADV", "time", []),
    ("NOW", "now", "ADV", "time", ["currently"]),
    ("LATER", "later", "ADV", "time", ["afterward"]),
    ("SOON", "soon", "ADV", "time", []),
    ("BEFORE", "before", "ADV", "time", ["earlier"]),
    ("AFTER", "after", "ADV", "time", []),
    ("ALWAYS", "always", "ADV", "time", []),
    ("SOMETIMES", "sometimes", "ADV", "time", []),
    ("MORNING", "morning", "NOUN", "time", []),
    ("AFTERNOON", "afternoon", "NOUN", "time", []),
    ("EVENING", "evening", "NOUN", "time", []),
    ("NIGHT", "night", "NOUN", "time", []),
    ("TIME", "time", "NOUN", "time", ["clock"]),
    ("MINUTE", "minute", "NOUN", "time", []),
    ("HOUR", "hour", "NOUN", "time", []),
    ("DAY", "day", "NOUN", "time", []),
    ("WEEK", "week", "NOUN", "time", []),
    ("MONTH", "month", "NOUN", "time", []),
    ("YEAR", "year", "NOUN", "time", []),
    # Common verbs
    ("GO", "go", "VERB", "verbs", ["leave"]),
    ("COME", "come", "VERB", "verbs", ["arrive"]),
    ("WALK", "walk", "VERB", "verbs", []),
    ("RUN", "run", "VERB", "verbs", []),
    ("SIT", "sit", "VERB", "verbs", []),
    ("STAND", "stand", "VERB", "verbs", []),
    ("STOP", "stop", "VERB", "verbs", ["halt"]),
    ("WAIT", "wait", "VERB", "verbs", ["pause"]),
    ("START", "start", "VERB", "verbs", ["begin"]),
    ("FINISH", "finish", "VERB", "verbs", ["end", "done", "complete"]),
    ("EAT", "eat", "VERB", "verbs", ["food", "meal"]),
    ("DRINK", "drink", "VERB", "verbs", []),
    ("SLEEP", "sleep", "VERB", "verbs", ["rest"]),
    ("WAKE-UP", "wake", "VERB", "verbs", []),
    ("WANT", "want", "VERB", "verbs", ["wish"]),
    ("NEED", "need", "VERB", "verbs", ["must", "require"]),
    ("HAVE", "have", "VERB", "verbs", ["own", "got"]),
    ("LIKE", "like", "VERB", "verbs", ["enjoy"]),
    ("LOVE", "love", "VERB", "verbs", []),
    ("KNOW", "know", "VERB", "verbs", []),
    ("THINK", "think", "VERB", "verbs", ["believe"]),
    ("REMEMBER", "remember", "VERB", "verbs", []),
    ("FORGET", "forget", "VERB", "verbs", []),
    ("UNDERSTAND", "understand", "VERB", "verbs", ["comprehend"]),
    ("SEE", "see", "VERB", "verbs", ["look", "watch"]),
    ("HEAR", "hear", "VERB", "verbs", ["listen"]),
    ("SPEAK", "speak", "VERB", "verbs", ["talk", "say", "tell"]),
    ("ASK", "ask", "VERB", "verbs", []),
    ("READ", "read", "VERB", "verbs", []),
    ("WRITE", "write", "VERB", "verbs", ["type"]),
    ("HELP", "help", "VERB", "verbs", ["assist", "support"]),
    ("WORK", "work", "VERB", "verbs", ["job"]),
    ("PLAY", "play", "VERB", "verbs", []),
    ("MAKE", "make", "VERB", "verbs", ["build", "create"]),
    ("USE", "use", "VERB", "verbs", []),
    ("GIVE", "give", "VERB", "verbs", ["offer"]),
    ("TAKE", "take", "VERB", "verbs", ["get"]),
    ("BUY", "buy", "VERB", "verbs", ["purchase"]),
    ("PAY", "pay", "VERB", "verbs", []),
    ("OPEN", "open", "VERB", "verbs", []),
    ("CLOSE", "close", "VERB", "verbs", ["shut"]),
    ("CALL", "call", "VERB", "verbs", []),
    ("SEND", "send", "VERB", "verbs", []),
    ("MEET", "meet", "VERB", "verbs", []),
    ("TRY", "try", "VERB", "verbs", ["attempt"]),
    ("CHECK", "check", "VERB", "verbs", ["verify"]),
    ("SHOW", "show", "VERB", "verbs", ["display"]),
    ("FIND", "find", "VERB", "verbs", ["search"]),
    ("CAN", "can", "VERB", "verbs", ["able"]),
    ("WILL", "will", "VERB", "verbs", ["future"]),
    # Questions
    ("WHAT", "what", "PRON", "questions", []),
    ("WHERE", "where", "ADV", "questions", []),
    ("WHO", "who", "PRON", "questions", []),
    ("WHEN", "when", "ADV", "questions", []),
    ("WHY", "why", "ADV", "questions", []),
    ("HOW", "how", "ADV", "questions", []),
    ("WHICH", "which", "DET", "questions", []),
    ("HOW-MUCH", "cost", "NOUN", "questions", ["price"]),
    # Places
    ("HOME", "home", "NOUN", "places", ["house"]),
    ("ROOM", "room", "NOUN", "places", []),
    ("HOSPITAL", "hospital", "NOUN", "places", ["clinic"]),
    ("PHARMACY", "pharmacy", "NOUN", "places", []),
    ("OFFICE", "office", "NOUN", "places", []),
    ("SHOP", "shop", "NOUN", "places", ["store", "market"]),
    ("BANK", "bank", "NOUN", "places", []),
    ("CITY", "city", "NOUN", "places", ["town"]),
    ("COUNTRY", "country", "NOUN", "places", ["nation"]),
    ("PAKISTAN", "pakistan", "PROPN", "places", []),
    ("ROAD", "road", "NOUN", "places", ["street"]),
    # Food & drink
    ("WATER", "water", "NOUN", "food", []),
    ("TEA", "tea", "NOUN", "food", ["chai"]),
    ("BREAD", "bread", "NOUN", "food", ["roti"]),
    ("RICE", "rice", "NOUN", "food", []),
    ("MILK", "milk", "NOUN", "food", []),
    ("FRUIT", "fruit", "NOUN", "food", []),
    # Community, accessibility & media
    ("DEAF", "deaf", "ADJ", "community", []),
    ("HEARING", "hearing", "ADJ", "community", []),
    ("SIGN", "sign", "VERB", "community", ["signing"]),
    ("INTERPRETER", "interpreter", "NOUN", "community", ["translator"]),
    ("CAPTION", "caption", "NOUN", "community", ["subtitle", "captions"]),
    ("AVATAR", "avatar", "NOUN", "community", []),
    ("VIDEO", "video", "NOUN", "media", ["clip"]),
    ("CAMERA", "camera", "NOUN", "media", []),
    ("PHONE", "phone", "NOUN", "media", ["mobile"]),
    ("INTERNET", "internet", "NOUN", "media", ["online"]),
    ("MESSAGE", "message", "NOUN", "media", ["text"]),
    ("VOICE", "voice", "NOUN", "media", ["speech", "audio"]),
    ("SOUND", "sound", "NOUN", "media", ["noise"]),
    # Descriptions & feelings
    ("GOOD", "good", "ADJ", "descriptions", ["fine", "great", "well", "nice"]),
    ("BAD", "bad", "ADJ", "descriptions", ["poor", "wrong"]),
    ("RIGHT", "right", "ADJ", "descriptions", ["correct", "true"]),
    ("BIG", "big", "ADJ", "descriptions", ["large"]),
    ("SMALL", "small", "ADJ", "descriptions", ["little"]),
    ("FAST", "fast", "ADJ", "descriptions", ["quick", "quickly"]),
    ("SLOW", "slow", "ADJ", "descriptions", ["slowly"]),
    ("NEW", "new", "ADJ", "descriptions", []),
    ("OLD", "old", "ADJ", "descriptions", []),
    ("EASY", "easy", "ADJ", "descriptions", ["simple"]),
    ("HARD", "hard", "ADJ", "descriptions", ["difficult"]),
    ("IMPORTANT", "important", "ADJ", "descriptions", []),
    ("READY", "ready", "ADJ", "descriptions", []),
    ("CLEAR", "clear", "ADJ", "descriptions", []),
    ("FREE", "free", "ADJ", "descriptions", []),
    ("SAFE", "safe", "ADJ", "descriptions", []),
    ("HAPPY", "happy", "ADJ", "feelings", ["glad", "joy"]),
    ("SAD", "sad", "ADJ", "feelings", ["unhappy"]),
    ("ANGRY", "angry", "ADJ", "feelings", ["mad"]),
    ("TIRED", "tired", "ADJ", "feelings", []),
    ("AFRAID", "afraid", "ADJ", "feelings", ["scared"]),
    ("SURPRISED", "surprised", "ADJ", "feelings", []),
    # Health & emergency
    ("EMERGENCY", "emergency", "NOUN", "emergency", ["urgent"]),
    ("DOCTOR", "doctor", "NOUN", "emergency", []),
    ("NURSE", "nurse", "NOUN", "emergency", []),
    ("AMBULANCE", "ambulance", "NOUN", "emergency", []),
    ("POLICE", "police", "NOUN", "emergency", []),
    ("MEDICINE", "medicine", "NOUN", "emergency", ["drug"]),
    ("PAIN", "pain", "NOUN", "emergency", ["hurt", "ache", "headache"]),
    ("SICK", "sick", "ADJ", "emergency", ["ill"]),
    ("FIRE", "fire", "NOUN", "emergency", []),
    ("DANGER", "danger", "NOUN", "emergency", []),
    ("MONEY", "money", "NOUN", "basics", ["cash"]),
    ("NUMBER", "number", "NOUN", "basics", []),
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
        print(f"wrote {out} ({len(CONCEPTS)} concepts)")
