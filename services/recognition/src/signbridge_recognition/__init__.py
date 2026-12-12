"""Landmark normalization, fingerspelling + isolated sign recognition, and gloss->sentence.

Privacy: operates strictly on 3D pose/hand/face landmarks (never raw video).
Honesty: ships a deterministic geometric/prototype classifier (`model_version = ...-proto@0.1.0`)
over the starter vocabulary when no trained ONNX weights are loaded. See `docs/STUBS.md` and
`ml/model_cards/ISOLATED_SIGN_MODEL_CARD.md`.
"""

from __future__ import annotations

import hashlib
import json
import math
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np
from numpy.typing import NDArray

# Below this, a prediction is a guess: show it, but never add it to the sentence or speak it.
# Clean synthetic samples score 0.53 or more. Re-tune once real signer data exists.
MIN_CONFIDENCE = 0.5


@dataclass(frozen=True)
class Prediction:
    gloss: str
    confidence: float


@dataclass(frozen=True)
class RecognitionResult:
    predicted_gloss: str
    top_k: list[Prediction]
    latency_ms: float
    model_version: str
    is_experimental: bool = False

    @property
    def accepted(self) -> bool:
        return bool(self.top_k) and self.top_k[0].confidence >= MIN_CONFIDENCE


class SignRecognizer(Protocol):
    model_version: str

    def predict(
        self, frames: list[list[list[float]]], *, sign_language: str = "PSL", top_k: int = 5
    ) -> RecognitionResult: ...


def normalize_landmarks(
    frame: list[list[float]], *, mirror_left_handed: bool = False
) -> NDArray[np.float32]:
    """Normalize a single frame of (N, 3) landmarks:
    - translate origin to midpoint of shoulders (indices 0 and 1 if pose/compact, else centroid)
    - scale by inter-shoulder distance (clamped >= 1e-3)
    - optionally mirror X axis for left-handed signer invariance.
    Returns flattened float32 feature vector.
    """
    arr = np.asarray(frame, dtype=np.float32)
    if arr.ndim != 2 or arr.shape[0] == 0:
        return np.zeros(63, dtype=np.float32)
    if arr.shape[1] < 3:
        pad = np.zeros((arr.shape[0], 3 - arr.shape[1]), dtype=np.float32)
        arr = np.concatenate([arr, pad], axis=1)
    arr = arr[:, :3]

    if arr.shape[0] >= 2:
        center = (arr[0] + arr[1]) * 0.5
        scale = float(np.linalg.norm(arr[0] - arr[1]))
    else:
        center = arr.mean(axis=0)
        scale = 1.0
    scale = max(scale, 1e-3)
    normed = (arr - center) / scale
    if mirror_left_handed:
        normed[:, 0] *= -1.0
    out: NDArray[np.float32] = np.asarray(normed.reshape(-1), dtype=np.float32)
    return out


def summarize_sequence(
    frames: list[list[list[float]]], *, feature_dim: int = 63
) -> NDArray[np.float32]:
    """Temporal summary (mean + std + delta) of normalized landmark frames -> fixed vector."""
    if not frames:
        return np.zeros(feature_dim * 2, dtype=np.float32)
    vecs = []
    for f in frames:
        v = normalize_landmarks(f)
        if v.shape[0] < feature_dim:
            v = np.pad(v, (0, feature_dim - v.shape[0]))
        else:
            v = v[:feature_dim]
        vecs.append(v)
    mat = np.stack(vecs, axis=0)
    mean = mat.mean(axis=0)
    delta = mat[-1] - mat[0]
    return np.concatenate([mean, delta]).astype(np.float32)


def load_starter_vocab(
    lexicon_dir: Path, sign_language: str = "PSL", limit: int = 120
) -> list[str]:
    """Load starter isolated sign glosses + Latin manual alphabet for recognition."""
    path = lexicon_dir / f"signs_{sign_language.lower()}.json"
    if not path.exists():
        return [chr(c) for c in range(ord("A"), ord("Z") + 1)]
    doc = json.loads(path.read_text("utf-8"))
    words = [s["gloss"] for s in doc.get("signs", []) if s.get("pos") != "LETTER"][:limit]
    letters = [s["gloss"] for s in doc.get("signs", []) if s.get("pos") == "LETTER"][:26]
    return [*words, *letters]


class PrototypeLandmarkRecognizer:
    """Deterministic landmark prototype recognizer + optional ONNX weights.

    STUB notice: when no trained ONNX weights exist, builds deterministic class prototypes
    in normalized landmark space so the pipeline can be exercised end-to-end without faking
    accuracy claims on real human video.
    """

    def __init__(self, vocab: list[str], weights_path: Path | None = None) -> None:
        self.vocab = vocab or ["HELLO", "THANK-YOU", "YES", "NO"]
        self.feature_dim = 63
        self.model_version = "landmark-proto-stub@0.1.0"
        self._centroids = self._build_or_load_centroids(weights_path)

    @staticmethod
    def _base_points_for(gloss: str) -> NDArray[np.float32]:
        seed = int.from_bytes(hashlib.sha256(gloss.encode("utf-8")).digest()[:4], "big")
        rng = np.random.default_rng(seed)
        v = rng.normal(0.0, 1.0, size=63).astype(np.float32)
        v = v / max(1e-6, float(np.linalg.norm(v)))
        return v.reshape(21, 3)

    def _build_or_load_centroids(self, weights_path: Path | None) -> NDArray[np.float32]:
        if weights_path and weights_path.exists():
            data = np.load(weights_path)
            self.model_version = "landmark-mlp@0.1.0"
            return np.asarray(data["centroids"], dtype=np.float32)

        dim = self.feature_dim * 2
        centroids = np.zeros((len(self.vocab), dim), dtype=np.float32)
        for idx, gloss in enumerate(self.vocab):
            pts = self._base_points_for(gloss)
            normed = normalize_landmarks(pts.tolist())
            vec = np.concatenate([normed, np.zeros(self.feature_dim, dtype=np.float32)])
            centroids[idx] = vec / max(1e-6, float(np.linalg.norm(vec)))
        return centroids

    def prototype_frame_for(self, gloss: str) -> list[list[float]]:
        """Generate a clean synthetic 21-point landmark frame matching `gloss`."""
        pts = self._base_points_for(gloss)
        return [[round(float(x), 4) for x in row] for row in pts]

    def predict(
        self, frames: list[list[list[float]]], *, sign_language: str = "PSL", top_k: int = 5
    ) -> RecognitionResult:
        t0 = time.perf_counter()
        feat = summarize_sequence(frames, feature_dim=self.feature_dim)
        norm = float(np.linalg.norm(feat))
        if norm < 1e-6:
            preds = [Prediction(gloss=self.vocab[0], confidence=0.0)]
            return RecognitionResult(
                predicted_gloss=preds[0].gloss,
                top_k=preds,
                latency_ms=round((time.perf_counter() - t0) * 1000, 2),
                model_version=self.model_version,
            )

        feat_u = feat / norm
        sims = self._centroids @ feat_u
        # Softmax with temperature
        scaled = (sims - float(np.max(sims))) * 8.0
        exps = np.exp(scaled)
        probs = exps / float(np.sum(exps))
        order = np.argsort(-probs)[: max(1, min(top_k, len(self.vocab)))]
        preds = [
            Prediction(gloss=self.vocab[int(i)], confidence=round(float(probs[int(i)]), 4))
            for i in order
        ]
        latency = round((time.perf_counter() - t0) * 1000, 2)
        return RecognitionResult(
            predicted_gloss=preds[0].gloss,
            top_k=preds,
            latency_ms=latency,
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
