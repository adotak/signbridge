"""Generator for the lexicon seed files: starter concepts, recorded PSL signs, manual alphabets.

Run: python data/lexicon_seed/build_seed.py  (after `node data/signs/build.mjs`)

PSL entries with a `clip_id` play a real recording from `data/signs`. Entries without one are words
SignBridge knows but has no sign for; the avatar spells them. Every entry stays `draft` until a Deaf
reviewer confirms that the word and the recording belong together (Section 8.6).
"""

from __future__ import annotations

import json
import re
from pathlib import Path

HERE = Path(__file__).parent
CLIPS = HERE.parent / "signs" / "psl.clips.json"

# (gloss, lemma, pos, category, synonyms)
CONCEPTS: list[tuple[str, str, str, str, list[str]]] = [
    # Greetings & politeness
    ("HELLO", "hello", "INTJ", "greetings", ["hi", "hey", "salam", "assalam"]),
    ("GOODBYE", "goodbye", "INTJ", "greetings", ["bye", "farewell"]),
    ("THANK-YOU", "thank", "INTJ", "greetings", ["thank you", "thanks", "shukriya"]),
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
    ("VERY", "very", "ADV", "basics", ["very much", "really"]),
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


# Concepts whose words also match a sign with another meaning. None = no recording; spell it.
CLIP_OVERRIDES: dict[str, str | None] = {
    "ME": "i(me)",
    "CLOSE": "shut",
    "EXCUSE-ME": "forgive",
    "NEED": "necessary",  # the recording is labelled ضرورت (need) as well as ضروری
    "PRACTICE": None,  # "train" is the vehicle
    "SLEEP": None,  # "rest" is not sleep
    "HAVE": None,  # the recording is the Urdu auxiliary, not possession
    "BAD": None,  # "poor" is poverty
    "RIGHT": None,  # the recording is a legal right
}


def load_clips() -> list[dict[str, object]]:
    return list(json.loads(CLIPS.read_text("utf-8"))["signs"])


def gloss_for(label: str) -> str:
    return re.sub(r"[^A-Z0-9]+", "-", label.upper()).strip("-")


def add_recordings(signs: list[dict[str, object]]) -> None:
    """Attach recorded clips to the starter concepts, then add every other recorded sign."""
    clips = [c for c in load_clips() if c["category"] != "letters" or c["en"] or c["ur"]]
    by_label = {str(c["clip_id"]).split("_", 1)[1]: c for c in clips}
    by_word: dict[str, dict[str, object]] = {}
    for c in clips:
        for w in c["en"]:  # type: ignore[attr-defined]
            by_word.setdefault(w, c)

    used: dict[str, dict[str, object]] = {}
    glosses = {str(s["gloss"]) for s in signs}
    claimed: set[str] = set()
    for s in signs:
        words = [str(s["lemma"]).replace("-", " "), str(s["gloss"]).lower().replace("-", " ")]
        words += [str(w) for w in s["synonyms"]]  # type: ignore[attr-defined]
        gloss = str(s["gloss"])
        clip = (
            by_label.get(CLIP_OVERRIDES[gloss] or "")
            if gloss in CLIP_OVERRIDES
            else next((by_word[w] for w in words if w in by_word), None)
        )
        # A synonym with a recording of its own ("my", "rest") belongs to that recording.
        s["synonyms"] = [w for w in words[2:] if by_word.get(w, clip) is clip]
        claimed.update([*words[:2], *s["synonyms"]])  # type: ignore[misc]
        if clip is None:
            continue
        s["clip_id"], s["duration_ms"] = clip["clip_id"], clip["duration_ms"]
        s["words_ur"] = clip["ur"]
        used.setdefault(str(clip["clip_id"]), s)

    for n, c in enumerate(clips, start=1):
        label = str(c["clip_id"]).split("_", 1)[1]
        en = [str(w) for w in c["en"]]  # type: ignore[attr-defined]
        ur = [str(w) for w in c["ur"]]  # type: ignore[attr-defined]
        fresh = [w for w in en if w not in claimed]
        if owner := used.get(str(c["clip_id"])):
            owner["synonyms"] = [*owner["synonyms"], *fresh]  # type: ignore[misc]
            continue
        gloss = gloss_for(label.split("(")[0] if c["category"] != "letters" else (en + ur)[0])
        if not gloss or gloss in glosses:
            gloss = gloss_for(label)
        if gloss in glosses:
            gloss = f"{gloss}-ALT"
        glosses.add(gloss)
        words = fresh or ur
        signs.append(
            {
                "id": f"psl_r{n:04d}",
                "gloss": gloss,
                "lemma": words[0] if words else gloss.lower(),
                "pos": None,
                "category": c["category"],
                "synonyms": words[1:],
                "words_ur": ur,
                "definition": None,
                "clip_id": c["clip_id"],
                "duration_ms": c["duration_ms"],
                "status": "draft",
            }
        )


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
    if lang == "PSL":
        add_recordings(signs)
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
    if lang == "PSL":
        source = (
            "SignBridge starter concepts + recorded signs from sign-language-translator "
            "(Hamza Foundation Academy for the Deaf, Lahore)"
        )
        licence = "Apache-2.0 (concept list); CC BY 4.0 (recorded signs and their words)"
    else:
        source = "SignBridge starter concept list (no recorded signs yet)"
        licence = "Apache-2.0 (metadata only; no sign media)"
    return {"sign_language": lang, "source": source, "license": licence, "signs": signs}


if __name__ == "__main__":
    for lang in ("ASL", "PSL"):
        out = HERE / f"signs_{lang.lower()}.json"
        doc = build(lang)
        out.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", "utf-8")
        print(f"wrote {out} ({len(doc['signs'])} entries)")
