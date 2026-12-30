"""Staged rule-based Text -> Sign Gloss pipeline (Section 7.3).

Do not do word-for-word mapping. Pipeline stages:
1. Clause segmentation
2. Normalization (contractions, numbers)
3. Linguistic analysis (sentence type: yes/no, wh, negation, conditional, exclamation)
4. Semantic simplification (drop function words per YAML rules, lemmatize)
5. Reordering to target sign-language grammar (loaded from `data/rules/<lang>.yaml`)
6. Lexicon lookup (exact lemma / synonym -> fingerspelling fallback for OOV)
7. Non-manual signal (NMS) attachment (brows, headshake, head tilt)
8. Validated `SignScript` JSON output.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, Protocol

import yaml

from .signscript import (
    SIGNSCRIPT_VERSION,
    Emotion,
    FingerspellToken,
    NmsTrack,
    NonManualSignal,
    NumberToken,
    Segment,
    SentenceType,
    SignScript,
    SignToken,
    Source,
    Token,
)

# Latin sentence marks need following whitespace ("2.5", "e.g."); Urdu ones do not.
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|(?<=[۔؟])\s*|\n+")
# Commas/colons inside a number ("1,000", "10:30") do not separate clauses.
PHRASE_SPLIT_RE = re.compile(r"[,;:،؛](?!\d)")
WORD_RE = re.compile(r"[0-9]+(?:\.[0-9]+)+|[^\W_]+(?:'[^\W_]+)?")
NUMBER_RE = re.compile(r"^[0-9]+(?:\.[0-9]+)?$")
THOUSANDS_RE = re.compile(r"(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])")
ARABIC_SCRIPT_RE = re.compile(r"[\u0620-\u064a\u066e-\u06d3]")
PASHTO_ONLY_RE = re.compile(r"[ټډړږښځڅڼېۍګ]")

_CHAR_MAP: dict[int, str | None] = {
    ord("’"): "'",
    ord("‘"): "'",
    ord("٫"): ".",  # Arabic decimal separator
    ord("٬"): ",",  # Arabic thousands separator
    0x200C: None,  # zero-width non-joiner
    0x200D: None,
    0x0640: None,  # tatweel
    0x0670: None,
    **dict.fromkeys(range(0x064B, 0x0660)),  # Arabic diacritics
    **{ord(c): str(i) for i, c in enumerate("٠١٢٣٤٥٦٧٨٩")},
    **{ord(c): str(i) for i, c in enumerate("۰۱۲۳۴۵۶۷۸۹")},
}


# Arabic-keyboard letters that Urdu writes differently. Applied to Urdu only: Pashto keeps "ه".
_URDU_SPELLING = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", "ة": "ہ", "ه": "ہ"})


def normalize_urdu(text: str) -> str:
    return normalize_text(text).translate(_URDU_SPELLING)


def normalize_text(text: str) -> str:
    """Unify apostrophes, digits and Urdu spelling variants before tokenizing."""
    out = unicodedata.normalize("NFC", text).translate(_CHAR_MAP)
    return THOUSANDS_RE.sub(lambda m: m.group().replace(",", ""), out)


SentenceKind = Literal[
    "statement",
    "yes_no_question",
    "wh_question",
    "negation",
    "conditional",
    "imperative",
    "exclamation",
]


@dataclass(frozen=True)
class LexiconEntry:
    sign_id: str
    gloss: str
    lemma: str
    pos: str | None = None
    status: str = "draft"
    # Recorded motion. Without it the avatar spells the word.
    clip_id: str | None = None
    duration_ms: int | None = None


MAX_PHRASE_WORDS = 5


@dataclass
class Lexicon:
    """`by_word` is keyed by English and Urdu words, and by phrases such as "ice cream"."""

    sign_language: str
    by_word: dict[str, LexiconEntry] = field(default_factory=dict)

    @classmethod
    def from_seed_file(cls, path: Path) -> Lexicon:
        doc = json.loads(path.read_text("utf-8"))
        lang = str(doc["sign_language"]).upper()
        by_word: dict[str, LexiconEntry] = {}
        urdu: dict[str, LexiconEntry] = {}
        for s in doc.get("signs", []):
            if s.get("pos") == "LETTER":
                continue
            entry = LexiconEntry(
                sign_id=s["id"],
                gloss=s["gloss"],
                lemma=s["lemma"].lower(),
                pos=s.get("pos"),
                status=s.get("status", "draft"),
                clip_id=s.get("clip_id"),
                duration_ms=s.get("duration_ms"),
            )
            by_word.setdefault(entry.lemma, entry)
            by_word.setdefault(entry.gloss.lower(), entry)
            for syn in s.get("synonyms", []):
                by_word.setdefault(str(syn).lower(), entry)
            for word in s.get("words_ur", []):
                urdu.setdefault(normalize_urdu(str(word)), entry)
        for word, entry in urdu.items():
            by_word.setdefault(word, entry)
        return cls(sign_language=lang, by_word=by_word)

    def phrase_at(self, words: list[str], i: int) -> tuple[str, int] | None:
        """Longest multi-word entry starting at `words[i]`, with its length."""
        for n in range(min(MAX_PHRASE_WORDS, len(words) - i), 1, -1):
            for sep in (" ", "-"):
                phrase = sep.join(words[i : i + n])
                if phrase in self.by_word:
                    return phrase, n
        return None


@dataclass(frozen=True)
class GrammarRules:
    sign_language: str
    version: str
    drop_words: frozenset[str]
    contractions: dict[str, str]
    lemmas: dict[str, str]
    time_words: frozenset[str]
    wh_words: frozenset[str]
    negation_words: frozenset[str]
    yes_no_starters: frozenset[str]
    time_first: bool
    wh_position: Literal["final", "keep"]
    negation_position: Literal["final", "keep"]
    prefer_sov: bool
    nms_rules: dict[str, list[dict[str, str]]]
    clause_connectors: frozenset[str] = frozenset()

    @classmethod
    def from_yaml(cls, path: Path) -> GrammarRules:
        raw = yaml.safe_load(path.read_text("utf-8"))
        ordering = raw.get("ordering", {})
        return cls(
            sign_language=str(raw["sign_language"]).upper(),
            version=str(raw.get("version", "0.1.0")),
            drop_words=frozenset(str(w).lower() for w in raw.get("drop_words", [])),
            contractions={
                str(k).lower(): str(v).lower() for k, v in raw.get("contractions", {}).items()
            },
            lemmas={str(k).lower(): str(v).lower() for k, v in raw.get("lemmas", {}).items()},
            time_words=frozenset(str(w).lower() for w in raw.get("time_words", [])),
            wh_words=frozenset(str(w).lower() for w in raw.get("wh_words", [])),
            negation_words=frozenset(str(w).lower() for w in raw.get("negation_words", [])),
            yes_no_starters=frozenset(str(w).lower() for w in raw.get("yes_no_starters", [])),
            time_first=bool(ordering.get("time_first", True)),
            wh_position=ordering.get("wh_position", "final"),
            negation_position=ordering.get("negation_position", "final"),
            prefer_sov=bool(ordering.get("prefer_sov", False)),
            nms_rules=raw.get("nms", {}),
            clause_connectors=frozenset(str(w).lower() for w in raw.get("clause_connectors", [])),
        )


@dataclass(frozen=True)
class UrduSource:
    """Maps Urdu words to the English lemmas the lexicon is keyed by."""

    drop_words: frozenset[str]
    question_particle: str
    clause_initial: dict[str, str]
    phrases: dict[str, str]
    words: dict[str, str]

    @classmethod
    def from_yaml(cls, path: Path) -> UrduSource:
        raw = yaml.safe_load(path.read_text("utf-8"))

        def mapping(key: str) -> dict[str, str]:
            return {normalize_urdu(str(k)): str(v) for k, v in raw.get(key, {}).items()}

        return cls(
            drop_words=frozenset(normalize_urdu(str(w)) for w in raw.get("drop_words", [])),
            question_particle=normalize_urdu(str(raw["question_particle"])),
            clause_initial=mapping("clause_initial"),
            phrases=mapping("phrases"),
            words=mapping("words"),
        )

    def is_yes_no(self, words: list[str]) -> bool:
        return len(words) > 1 and words[0] == self.question_particle

    def to_lemmas(self, words: list[str], lexicon: Lexicon) -> list[Word]:
        """Translate known words. Others pass through: the lexicon may know the Urdu word itself."""
        if self.is_yes_no(words):
            words = words[1:]
        out: list[Word] = []
        i = 0
        while i < len(words):
            pair = " ".join(words[i : i + 2])
            if pair in self.phrases:
                out.append(Word(self.phrases[pair], pair))
                i += 2
                continue
            if found := lexicon.phrase_at(words, i):
                out.append(Word(found[0], found[0]))
                i += found[1]
                continue
            w = words[i]
            if i == 0 and w in self.clause_initial:
                out.append(Word(self.clause_initial[w], w))
            elif w not in self.drop_words:
                lemma = self.words.get(w, w)
                known = lexicon.by_word.get(lemma)
                # Prefer a recording of the Urdu word over a concept that could only be spelled.
                if (known is None or known.clip_id is None) and w in lexicon.by_word:
                    lemma = w
                out.append(Word(lemma, w))
            i += 1
        return out


@dataclass(frozen=True)
class Word:
    lemma: str
    source: str


@dataclass(frozen=True)
class RomanUrdu:
    """Urdu typed in Latin letters ("aap ka naam kya hai"), converted to Urdu script first."""

    words: dict[str, str]

    @classmethod
    def from_yaml(cls, path: Path) -> RomanUrdu:
        raw = yaml.safe_load(path.read_text("utf-8"))
        words: dict[str, str] = {}
        for urdu, spellings in raw["words"].items():
            for spelling in str(spellings).split():
                words.setdefault(spelling, normalize_urdu(str(urdu)))
        return cls(words=words)

    def matches(self, words: list[str], is_english: Callable[[str], bool]) -> bool:
        """True when more words are Roman Urdu than English. Ties count as English."""
        roman = sum(w in self.words and not is_english(w) for w in words)
        shared = sum(w in self.words and is_english(w) for w in words)
        english = sum(w not in self.words and is_english(w) for w in words)
        return roman > english and roman >= shared

    def to_urdu(self, words: list[str]) -> list[str]:
        """Names and English words stay in Latin letters."""
        return [self.words.get(w, w) for w in words]


class TextToGlossTranslator(Protocol):
    def translate(
        self,
        text: str,
        *,
        source_lang: str = "en",
        t_start: float | None = None,
        t_end: float | None = None,
        speaker_id: str | None = None,
    ) -> SignScript: ...


class RuleBasedTranslator:
    """Data-driven baseline translator using YAML grammar rules + lexicon."""

    def __init__(
        self,
        rules: GrammarRules,
        lexicon: Lexicon,
        urdu: UrduSource | None = None,
        roman: RomanUrdu | None = None,
    ) -> None:
        self.rules = rules
        self.lexicon = lexicon
        self.urdu = urdu
        self.roman = roman

    def _is_english(self, word: str) -> bool:
        r = self.rules
        return (
            word in r.drop_words
            or word in r.lemmas
            or word in r.yes_no_starters
            or self._lemmatize(word) in self.lexicon.by_word
        )

    def _english_words(self, words: list[str]) -> list[Word]:
        out: list[Word] = []
        i = 0
        while i < len(words):
            if found := self.lexicon.phrase_at(words, i):
                out.append(Word(found[0], " ".join(words[i : i + found[1]])))
                i += found[1]
                continue
            if words[i] not in self.rules.drop_words:
                out.append(Word(self._lemmatize(words[i]), words[i]))
            i += 1
        return out

    def _normalize_words(self, clause: str) -> list[str]:
        raw_words = WORD_RE.findall(clause)
        out: list[str] = []
        for w in raw_words:
            low = w.lower()
            if low in self.rules.contractions:
                out.extend(self.rules.contractions[low].split())
            elif low.endswith("'s"):
                out.append(low[:-2])  # possessive
            else:
                out.append(low)
        return out

    def _detect_sentence_type(self, clause: str, words: list[str]) -> SentenceKind:
        stripped = clause.strip()
        if any(w in self.rules.wh_words for w in words) and (
            stripped.endswith(("?", "؟")) or (words and words[0] in self.rules.wh_words)
        ):
            return "wh_question"
        if stripped.endswith(("?", "؟")) or self._is_unpunctuated_question(stripped, words):
            return "yes_no_question"
        if words and words[0] == "if":
            return "conditional"
        if any(w in self.rules.negation_words for w in words):
            return "negation"
        if stripped.endswith("!"):
            return "exclamation"
        return "statement"

    def _is_unpunctuated_question(self, clause: str, words: list[str]) -> bool:
        """Live captions often omit "?", so "do you have pain" still counts as a question.

        "Do not take this" and "Have a seat." are commands or statements, not questions.
        """
        return (
            len(words) > 1
            and words[0] in self.rules.yes_no_starters
            and words[1] not in self.rules.negation_words
            and not clause.endswith((".", "!"))
        )

    def _lemmatize(self, word: str) -> str:
        if word in self.rules.lemmas:
            return self.rules.lemmas[word]
        if word in self.lexicon.by_word:
            return word
        # Light suffix stripping only if the stem exists in the lexicon.
        for suffix in ("ing", "ed", "es", "s"):
            if len(word) > len(suffix) + 2 and word.endswith(suffix):
                stem = word[: -len(suffix)]
                if stem in self.lexicon.by_word:
                    return stem
                if suffix == "ing" and (stem + "e") in self.lexicon.by_word:
                    return stem + "e"
        return word

    def _split_at_connectors(self, words: list[Word]) -> list[list[Word]]:
        chunks: list[list[Word]] = [[]]
        for w in words:
            if w.lemma in self.rules.clause_connectors and chunks[-1]:
                chunks.append([])
            chunks[-1].append(w)
        return [c for c in chunks if c]

    def _reorder(self, words: list[Word], *, prefer_sov: bool) -> list[Word]:
        """Reorder one clause. A leading connector (because, but, if) stays in front."""
        lead: list[Word] = []
        time_toks: list[Word] = []
        wh_toks: list[Word] = []
        neg_toks: list[Word] = []
        core: list[Word] = []

        if words and words[0].lemma in self.rules.clause_connectors:
            lead, words = words[:1], words[1:]

        for w in words:
            if self.rules.time_first and w.lemma in self.rules.time_words:
                time_toks.append(w)
            elif self.rules.wh_position == "final" and w.lemma in self.rules.wh_words:
                wh_toks.append(w)
            elif self.rules.negation_position == "final" and w.lemma in self.rules.negation_words:
                neg_toks.append(w)
            else:
                core.append(w)

        if prefer_sov and len(core) >= 3:
            # Simple SOV heuristic for PSL: if core[1] is a VERB and core[2] is NOUN/PROPN, swap.
            e1 = self.lexicon.by_word.get(core[1].lemma)
            e2 = self.lexicon.by_word.get(core[2].lemma)
            if e1 and e1.pos == "VERB" and (e2 is None or e2.pos in {None, "NOUN", "PROPN", "ADJ"}):
                core = [core[0], *core[2:], core[1]]

        return [*lead, *time_toks, *core, *neg_toks, *wh_toks]

    def _analyze(self, sentence: str, source_lang: str) -> tuple[SentenceKind, list[list[Word]]]:
        """Return the sentence type and its clauses, each already in sign order."""
        phrases = [self._normalize_words(p) for p in PHRASE_SPLIT_RE.split(sentence)]
        phrases = [p for p in phrases if p]
        surface = [w for p in phrases for w in p]
        is_urdu = (
            self.urdu is not None
            and ARABIC_SCRIPT_RE.search(sentence) is not None
            and PASHTO_ONLY_RE.search(sentence) is None
            and not source_lang.lower().startswith("ps")
        )

        if not is_urdu and self.urdu and self.roman and not source_lang.lower().startswith("en"):
            is_urdu = self.roman.matches(surface, self._is_english)
            if is_urdu:
                phrases = [self.roman.to_urdu(p) for p in phrases]

        clauses: list[list[Word]] = []
        yes_no = False
        for words in phrases:
            if is_urdu and self.urdu is not None:
                words = [normalize_urdu(w) for w in words]
                yes_no = yes_no or self.urdu.is_yes_no(words)
                mapped = self.urdu.to_lemmas(words, self.lexicon)
            else:
                mapped = self._english_words(words)
            clauses.extend(self._split_at_connectors(mapped))

        if is_urdu:
            surface = [w.lemma for c in clauses for w in c]
        kind = self._detect_sentence_type(sentence, surface)
        if yes_no and kind in ("statement", "negation"):
            kind = "yes_no_question"
        # Urdu is already verb-final, so only English-order input needs the SOV swap.
        sov = self.rules.prefer_sov and not is_urdu
        return kind, [self._reorder(c, prefer_sov=sov) for c in clauses]

    def _to_tokens(self, words: list[Word]) -> list[Token]:
        tokens: list[Token] = []
        for word in words:
            w = word.lemma
            if NUMBER_RE.match(w):
                mode: Literal["cardinal", "digits"] = "digits" if len(w) > 2 else "cardinal"
                tokens.append(
                    Token(
                        root=NumberToken(
                            type="number",
                            value=w,
                            mode=mode,
                            source_word=word.source,
                            confidence=1.0,
                        )
                    )
                )
                continue
            entry = self.lexicon.by_word.get(w)
            if entry is not None:
                # Exact lemma match has higher confidence than synonym match.
                conf = 0.95 if w == entry.lemma else 0.85
                tokens.append(
                    Token(
                        root=SignToken(
                            type="sign",
                            gloss=entry.gloss,
                            sign_id=entry.sign_id,
                            clip_id=entry.clip_id,
                            duration_ms=entry.duration_ms,
                            source_word=word.source,
                            confidence=conf,
                        )
                    )
                )
            else:
                # Out-of-vocabulary word -> fingerspelling fallback (Section 4.1 C5).
                clean = "".join(c for c in w if c.isalnum()).upper()
                if clean:
                    tokens.append(
                        Token(
                            root=FingerspellToken(
                                type="fingerspell",
                                text=clean,
                                source_word=word.source,
                                confidence=1.0,
                            )
                        )
                    )
        return tokens

    def _attach_nms(
        self, sentence_type: str, tokens: list[Token], clauses: list[list[Word]]
    ) -> list[NonManualSignal]:
        if not tokens:
            return []
        last = len(tokens) - 1
        # One span per negated clause, so a headshake never covers a clause that isn't negated.
        negated: list[tuple[int, int]] = []
        offset = 0
        for clause in clauses:
            idx = next(
                (i for i, w in enumerate(clause) if w.lemma in self.rules.negation_words), None
            )
            if idx is not None:
                negated.append((offset + idx, offset + len(clause) - 1))
            offset += len(clause)

        out: list[NonManualSignal] = []
        for spec in self.rules.nms_rules.get(sentence_type, []):
            scope = spec.get("scope", "all")
            if scope == "last":
                spans = [(last, last)]
            elif scope == "negation_and_after":
                spans = negated
            elif scope == "first_half":
                spans = [(0, max(0, last // 2))]
            else:
                spans = [(0, last)]
            track = spec["track"]
            if track not in ("brows", "head", "eyes", "mouth", "shoulders", "body"):
                continue
            out.extend(
                NonManualSignal(
                    track=NmsTrack(root=track),
                    action=spec["action"],
                    from_token=start,
                    to_token=end,
                )
                for start, end in spans
            )
        return out

    def translate(
        self,
        text: str,
        *,
        source_lang: str = "en",
        t_start: float | None = None,
        t_end: float | None = None,
        speaker_id: str | None = None,
    ) -> SignScript:
        sentences = [
            c.strip() for c in SENTENCE_SPLIT_RE.split(normalize_text(text).strip()) if c.strip()
        ]
        segments: list[Segment] = []
        for idx, sentence in enumerate(sentences, start=1):
            sentence_type, clauses = self._analyze(sentence, source_lang)
            tokens = self._to_tokens([w for c in clauses for w in c])
            nms = self._attach_nms(sentence_type, tokens, clauses)
            emotion = Emotion(
                label="urgent" if sentence_type == "exclamation" else "neutral",
                intensity=0.6 if sentence_type == "exclamation" else 0.1,
            )
            segments.append(
                Segment(
                    id=f"seg_{idx:03d}",
                    tokens=tokens,
                    nms=nms,
                    sentence_type=SentenceType(root=sentence_type),
                    emotion=emotion,
                    speaker_id=speaker_id,
                    source_text=sentence,
                )
            )
        return SignScript(
            version=SIGNSCRIPT_VERSION,
            sign_language=self.rules.sign_language,
            source=Source(lang=source_lang, text=text, t_start=t_start, t_end=t_end),
            segments=segments,
            rules_version=self.rules.version,
            model_version="rule-based@0.3.0",
        )


class LearnedTranslatorStub:
    """STUB: seq2seq / LLM text->gloss translator (Section 7.3).

    Delegates to the rule-based baseline until a trained text->gloss model is available.
    See docs/STUBS.md.
    """

    def __init__(self, fallback: RuleBasedTranslator) -> None:
        self._fallback = fallback

    def translate(
        self,
        text: str,
        *,
        source_lang: str = "en",
        t_start: float | None = None,
        t_end: float | None = None,
        speaker_id: str | None = None,
    ) -> SignScript:
        return self._fallback.translate(
            text, source_lang=source_lang, t_start=t_start, t_end=t_end, speaker_id=speaker_id
        )


def load_translator(sign_language: str, rules_dir: Path, lexicon_dir: Path) -> RuleBasedTranslator:
    code = sign_language.upper()
    rules_path = rules_dir / f"{code.lower()}.yaml"
    lex_path = lexicon_dir / f"signs_{code.lower()}.json"
    if not rules_path.exists():
        raise FileNotFoundError(f"No grammar rules file for {code}: {rules_path}")
    if not lex_path.exists():
        raise FileNotFoundError(f"No lexicon seed file for {code}: {lex_path}")
    urdu_path = rules_dir / "source_ur.yaml"
    roman_path = rules_dir / "source_roman_ur.yaml"
    return RuleBasedTranslator(
        GrammarRules.from_yaml(rules_path),
        Lexicon.from_seed_file(lex_path),
        UrduSource.from_yaml(urdu_path) if urdu_path.exists() else None,
        RomanUrdu.from_yaml(roman_path) if roman_path.exists() else None,
    )
