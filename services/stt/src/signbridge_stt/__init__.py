"""Pluggable Speech-to-Text (STT) adapters (Section 6 / 7.2).

Supports `faster-whisper` when installed; falls back cleanly to `StubTranscriber`
(clearly labelled `# STUB:` in docs/STUBS.md) in lightweight CPU/CI environments.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Protocol


@dataclass(frozen=True)
class TranscriptSegment:
    t_start: float
    t_end: float
    text: str
    lang: str = "en"
    confidence: float = 0.0
    speaker: str | None = None


class Transcriber(Protocol):
    model_version: str

    def transcribe_file(
        self, audio_path: Path, *, lang: str | None = None
    ) -> list[TranscriptSegment]: ...


class FasterWhisperTranscriber:
    """Real STT adapter backed by faster-whisper (CTranslate2)."""

    def __init__(self, model_size: str = "small", device: str = "auto") -> None:
        from faster_whisper import WhisperModel

        self._model = WhisperModel(model_size, device=device)
        self.model_version = f"faster-whisper-{model_size}@1.0"

    def transcribe_file(
        self, audio_path: Path, *, lang: str | None = None
    ) -> list[TranscriptSegment]:
        segments, info = self._model.transcribe(str(audio_path), language=lang)
        detected = getattr(info, "language", lang or "en")
        return [
            TranscriptSegment(
                t_start=round(float(s.start), 3),
                t_end=round(float(s.end), 3),
                text=str(s.text).strip(),
                lang=detected,
                confidence=round(
                    max(0.0, min(1.0, 1.0 + float(getattr(s, "avg_logprob", -0.2)))), 3
                ),
            )
            for s in segments
            if str(s.text).strip()
        ]


class StubTranscriber:
    """STUB: returned when faster-whisper is not installed or no audio track is supplied.

    Never fakes transcription results silently — returns an empty list and identifies itself
    via `model_version = "stt-stub@0.0.0"`. See docs/STUBS.md.
    """

    model_version = "stt-stub@0.0.0"

    def transcribe_file(
        self, audio_path: Path, *, lang: str | None = None
    ) -> list[TranscriptSegment]:
        return []


def get_transcriber(model_size: str = "small") -> Transcriber:
    try:
        return FasterWhisperTranscriber(model_size=model_size)
    except Exception:
        return StubTranscriber()
