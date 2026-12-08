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

CLAUSE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")
WORD_RE = re.compile(r"[A-Za-z0-9]+(?:'[A-Za-z]+)?")
DIGIT_RE = re.compile(r"^[0-9]+$")


@dataclass(frozen=True)
class LexiconEntry:
    sign_id: str
    gloss: str
    lemma: str
    pos: str | None = None
    status: str = "draft"


@dataclass
class Lexicon:
    sign_language: str
    by_word: dict[str, LexiconEntry] = field(default_factory=dict)

    @classmethod
    def from_seed_file(cls, path: Path) -> Lexicon:
        doc = json.loads(path.read_text("utf-8"))
        lang = str(doc["sign_language"]).upper()
        by_word: dict[str, LexiconEntry] = {}
        for s in doc.get("signs", []):
            if s.get("pos") == "LETTER":
                continue
            entry = LexiconEntry(
                sign_id=s["id"],
                gloss=s["gloss"],
                lemma=s["lemma"].lower(),
                pos=s.get("pos"),
                status=s.get("status", "draft"),
            )
            by_word.setdefault(entry.lemma, entry)
            by_word.setdefault(entry.gloss.lower(), entry)
            for syn in s.get("synonyms", []):
                by_word.setdefault(str(syn).lower(), entry)
        return cls(sign_language=lang, by_word=by_word)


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
        )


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

    def __init__(self, rules: GrammarRules, lexicon: Lexicon) -> None:
        self.rules = rules
        self.lexicon = lexicon

    def _normalize_words(self, clause: str) -> list[str]:
        raw_words = WORD_RE.findall(clause)
        out: list[str] = []
        for w in raw_words:
            low = w.lower()
            if low in self.rules.contractions:
                out.extend(self.rules.contractions[low].split())
            else:
                out.append(low)
        return out

    def _detect_sentence_type(
        self, clause: str, words: list[str]
    ) -> Literal[
        "statement",
        "yes_no_question",
        "wh_question",
        "negation",
        "conditional",
        "imperative",
        "exclamation",
    ]:
        stripped = clause.strip()
        if any(w in self.rules.wh_words for w in words) and (
            stripped.endswith("?") or (words and words[0] in self.rules.wh_words)
        ):
            return "wh_question"
        if stripped.endswith("?") or (words and words[0] in self.rules.yes_no_starters):
            return "yes_no_question"
        if words and words[0] == "if":
            return "conditional"
        if any(w in self.rules.negation_words for w in words):
            return "negation"
        if stripped.endswith("!"):
            return "exclamation"
        return "statement"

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

    def _reorder(self, words: list[str]) -> list[str]:
        time_toks: list[str] = []
        wh_toks: list[str] = []
        neg_toks: list[str] = []
        core: list[str] = []

        for w in words:
            if self.rules.time_first and w in self.rules.time_words:
                time_toks.append(w)
            elif self.rules.wh_position == "final" and w in self.rules.wh_words:
                wh_toks.append(w)
            elif self.rules.negation_position == "final" and w in self.rules.negation_words:
                neg_toks.append(w)
            else:
                core.append(w)

        if self.rules.prefer_sov and len(core) >= 3:
            # Simple SOV heuristic for PSL: if core[1] is a VERB and core[2] is NOUN/PROPN, swap.
            e1 = self.lexicon.by_word.get(core[1])
            e2 = self.lexicon.by_word.get(core[2])
            if e1 and e1.pos == "VERB" and (e2 is None or e2.pos in {"NOUN", "PROPN", "ADJ"}):
                core = [core[0], *core[2:], core[1]]

        return [*time_toks, *core, *neg_toks, *wh_toks]

    def _to_tokens(self, words: list[str]) -> list[Token]:
        tokens: list[Token] = []
        for w in words:
            if DIGIT_RE.match(w):
                mode: Literal["cardinal", "digits"] = "digits" if len(w) > 2 else "cardinal"
                tokens.append(
                    Token(
                        root=NumberToken(
                            type="number", value=w, mode=mode, source_word=w, confidence=1.0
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
                            source_word=w,
                            confidence=conf,
                        )
                    )
                )
            else:
                # Out-of-vocabulary word -> fingerspelling fallback (Section 4.1 C5).
                clean = re.sub(r"[^A-Za-z0-9]", "", w).upper()
                if clean:
                    tokens.append(
                        Token(
                            root=FingerspellToken(
                                type="fingerspell", text=clean, source_word=w, confidence=1.0
                            )
                        )
                    )
        return tokens

    def _attach_nms(
        self, sentence_type: str, tokens: list[Token], ordered_words: list[str]
    ) -> list[NonManualSignal]:
        if not tokens:
            return []
        last = len(tokens) - 1
        specs = self.rules.nms_rules.get(sentence_type, [])
        out: list[NonManualSignal] = []
        neg_idx = next(
            (i for i, w in enumerate(ordered_words) if w in self.rules.negation_words), 0
        )
        for spec in specs:
            scope = spec.get("scope", "all")
            if scope == "last":
                start, end = last, last
            elif scope == "negation_and_after":
                start, end = min(neg_idx, last), last
            elif scope == "first_half":
                start, end = 0, max(0, last // 2)
            else:
                start, end = 0, last
            track = spec["track"]
            if track in ("brows", "head", "eyes", "mouth", "shoulders", "body"):
                out.append(
                    NonManualSignal(
                        track=NmsTrack(root=track),
                        action=spec["action"],
                        from_token=start,
                        to_token=end,
                    )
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
        clauses = [c.strip() for c in CLAUSE_SPLIT_RE.split(text.strip()) if c.strip()]
        segments: list[Segment] = []
        for idx, clause in enumerate(clauses, start=1):
            norm = self._normalize_words(clause)
            sentence_type = self._detect_sentence_type(clause, norm)
            simplified = [self._lemmatize(w) for w in norm if w not in self.rules.drop_words]
            ordered = self._reorder(simplified)
            tokens = self._to_tokens(ordered)
            nms = self._attach_nms(sentence_type, tokens, ordered)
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
                    source_text=clause,
                )
            )
        return SignScript(
            version=SIGNSCRIPT_VERSION,
            sign_language=self.rules.sign_language,
            source=Source(lang=source_lang, text=text, t_start=t_start, t_end=t_end),
            segments=segments,
            rules_version=self.rules.version,
            model_version="rule-based@0.1.0",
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
    return RuleBasedTranslator(GrammarRules.from_yaml(rules_path), Lexicon.from_seed_file(lex_path))
