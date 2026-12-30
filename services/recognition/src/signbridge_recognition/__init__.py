"""Isolated sign recognition by matching against recorded signs, and gloss -> sentence.

This is the server-side twin of `packages/recognition` (TypeScript), which the web app runs on the
device. Clients send a *descriptor* (16 moments x 42 numbers) and never video or landmarks. The two
implementations are kept equal by `packages/recognition/test/fixtures/parity.json`.
"""

from __future__ import annotations

import json
import math
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

Array = NDArray[np.float32]

STEPS = 16
HAND_FEATURES = 21
FEATURES = HAND_FEATURES * 2
DESCRIPTOR_LENGTH = STEPS * FEATURES

# Same values as packages/recognition/src/matcher.ts.
_WEIGHTS = np.array([0, *[1.6] * 2, *[0.55] * 3, *[0.4] * 3, *[0.42] * 12], dtype=np.float32)
_MISSING_HAND = 1.1
_MAX_DISTANCE = 0.62
_MAX_RATIO = 0.9
_TEMPERATURE = 0.045
_SLACK = 3
_BAND = 5
_SKIP = 0.12
_WARP = 0.08
_MIRROR_PENALTY = 1.08
_QUANT = 42.0
_MIRROR_FEATURES = (1, 3, 6)  # sideways position, pointing direction and palm direction


@dataclass(frozen=True)
class Prediction:
    gloss: str
    confidence: float
    distance: float


@dataclass(frozen=True)
class RecognitionResult:
    top_k: list[Prediction]
    accepted: bool
    latency_ms: float
    model_version: str

    @property
    def predicted_gloss(self) -> str:
        return self.top_k[0].gloss


def mirror(descriptor: Array) -> Array:
    """The same sign made with the other hand."""
    d = descriptor.reshape(STEPS, 2, HAND_FEATURES)[:, ::-1].copy()
    d[:, :, _MIRROR_FEATURES] *= -1
    return d.reshape(-1)


def distances(query: Array, templates: Array) -> NDArray[np.float64]:
    """Dynamic-time-warping distance from one descriptor to each of N templates."""
    q = query.reshape(STEPS, 1, 1, 2, HAND_FEATURES)
    t = templates.reshape(1, -1, STEPS, 2, HAND_FEATURES)
    q_up, t_up = q[..., 0] > 0.5, t[..., 0] > 0.5
    apart = np.sqrt((((q - t) ** 2) * _WEIGHTS).sum(-1)) * 0.7
    step = np.where(q_up & t_up, apart, 0.0) + np.where(q_up != t_up, _MISSING_HAND, 0.0)
    cost = step.sum(-1)  # (query step, template, template step)

    n = templates.shape[0]
    prev = np.full((n, STEPS + 1), np.inf)
    prev[:, : _SLACK + 1] = np.arange(_SLACK + 1) * _SKIP
    for i in range(1, STEPS + 1):
        cur = np.full((n, STEPS + 1), np.inf)
        if i <= _SLACK:
            cur[:, 0] = i * _SKIP
        for j in range(max(1, i - _BAND), min(STEPS, i + _BAND) + 1):
            best = np.minimum(prev[:, j - 1], np.minimum(prev[:, j], cur[:, j - 1]) + _WARP)
            cur[:, j] = cost[i - 1, :, j - 1] + best
        prev = cur
    ends = prev[:, STEPS - _SLACK :] + np.arange(_SLACK, -1, -1) * _SKIP
    return np.asarray(ends.min(axis=1) / STEPS, dtype=np.float64)


class TemplateRecognizer:
    """Compares a sign with one recorded example of every sign in the dictionary."""

    def __init__(self, sign_language: str, glosses: list[str], templates: Array) -> None:
        self.sign_language = sign_language
        self.glosses = glosses
        self.templates = templates
        self.model_version = f"{sign_language.lower()}-templates@1.0.0"

    @classmethod
    def load(cls, sign_language: str, signs_dir: Path, lexicon_dir: Path) -> TemplateRecognizer:
        """Raises FileNotFoundError when a sign language has no recordings."""
        lang = sign_language.lower()
        index = json.loads((signs_dir / f"{lang}.templates.json").read_text("utf-8"))
        raw = np.fromfile(signs_dir / f"{lang}.templates.bin", dtype=np.int8)
        lexicon = json.loads((lexicon_dir / f"signs_{lang}.json").read_text("utf-8"))["signs"]
        gloss_of: dict[str, str] = {}
        for s in lexicon:
            if s.get("clip_id"):
                gloss_of.setdefault(s["clip_id"], s["gloss"])
        glosses = [gloss_of.get(i, i.split("_", 1)[-1].upper()) for i in index["ids"]]
        templates = (raw.astype(np.float32) / _QUANT).reshape(len(glosses), DESCRIPTOR_LENGTH)
        return cls(sign_language.upper(), glosses, templates)

    def predict(self, descriptor: list[float], *, top_k: int = 5) -> RecognitionResult:
        t0 = time.perf_counter()
        query = np.asarray(descriptor, dtype=np.float32)
        if query.shape != (DESCRIPTOR_LENGTH,) or not np.isfinite(query).all():
            raise ValueError(f"A descriptor is {DESCRIPTOR_LENGTH} finite numbers.")
        d = np.minimum(
            distances(query, self.templates),
            distances(mirror(query), self.templates) * _MIRROR_PENALTY,
        )
        order = np.argsort(d, kind="stable")[: max(top_k, 10)]
        ranked = d[order]
        scores = np.exp((ranked[0] - ranked) / _TEMPERATURE)
        scores = scores / scores.sum()
        return RecognitionResult(
            top_k=[
                Prediction(self.glosses[int(i)], round(float(s), 4), round(float(x), 4))
                for i, s, x in zip(order[:top_k], scores, ranked, strict=False)
            ],
            accepted=bool(ranked[0] <= _MAX_DISTANCE and ranked[0] / ranked[1] <= _MAX_RATIO),
            latency_ms=round((time.perf_counter() - t0) * 1000, 2),
            model_version=self.model_version,
        )


def gloss_to_sentence(glosses: list[str], *, target_lang: str = "en") -> str:
    """Convert recognized sign gloss sequence -> natural sentence (Section 7.7 Stage 3).

    Guarded: only expands/reorders recognized glosses without inventing new semantic content.
    """
    cleaned = [g.strip().upper() for g in glosses if g.strip()]
    if not cleaned:
        return ""

    # Collapse fingerspelling tokens (e.g. FS-A FS-L FS-I -> ALI)
    merged: list[str] = []
    fs_buf: list[str] = []
    for g in cleaned:
        if g.startswith("FS-") and len(g) == 4:
            fs_buf.append(g[3])
        else:
            if fs_buf:
                merged.append("".join(fs_buf).capitalize())
                fs_buf.clear()
            merged.append(g)
    if fs_buf:
        merged.append("".join(fs_buf).capitalize())

    # Simple Urdu/Pashto-friendly gloss map for counter mode
    if target_lang == "ur":
        ur_map = {
            "HELLO": "السلام علیکم",
            "THANK-YOU": "شکریہ",
            "YES": "جی ہاں",
            "NO": "نہیں",
            "HELP": "مدد چاہیے",
            "MEDICINE": "دوائی",
            "PAIN": "درد",
            "HOSPITAL": "ہسپتال",
            "DOCTOR": "ڈاکٹر",
            "WATER": "پانی",
            "PLEASE": "برائے مہربانی",
            "UNDERSTAND": "سمجھ گیا",
        }
        return " ".join(ur_map.get(g, g.lower().replace("-", " ")) for g in merged)

    words = [g.lower().replace("-", " ") if g.isupper() else g for g in merged]
    # Replace gloss "me" at subject position with "I"
    if words and words[0] == "me":
        words[0] = "I"
    sentence = " ".join(words)
    if not sentence:
        return ""
    sentence = sentence[0].upper() + sentence[1:]
    wh = {"what", "where", "who", "when", "why", "how"}
    if any(w in wh for w in words):
        return sentence + "?"
    if not sentence.endswith((".", "!", "?")):
        return sentence + "."
    return sentence


def levenshtein_ler(pred: str, target: str) -> float:
    """Character / letter error rate for fingerspelling evaluation (Section 16)."""
    if not target:
        return 0.0 if not pred else 1.0
    dp = list(range(len(target) + 1))
    for i, ch1 in enumerate(pred, start=1):
        prev = dp[0]
        dp[0] = i
        for j, ch2 in enumerate(target, start=1):
            cur = dp[j]
            dp[j] = prev if ch1 == ch2 else 1 + min(prev, dp[j], dp[j - 1])
            prev = cur
    return round(dp[-1] / math.ceil(len(target)), 4)
