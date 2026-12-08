"""Pluggable Text-to-Speech (TTS) with (text, voice, rate) hash cache (Section 6 & 10).

In lightweight CPU/dev mode without Piper/Azure binaries installed, `StubTTSAdapter` returns
`mode = "browser_speech_api"` with the deterministic cache key so the web/mobile client speaks
via the local Web Speech API / native OS TTS without faking audio bytes.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from typing import Literal, Protocol


@dataclass(frozen=True)
class TTSResult:
    cache_key: str
    mode: Literal["audio_wav", "browser_speech_api"]
    text: str
    voice: str
    rate: float
    model_version: str
    audio_bytes: bytes | None = None


class TTSAdapter(Protocol):
    model_version: str

    def synthesize(
        self, text: str, *, voice: str = "en-US-default", rate: float = 1.0
    ) -> TTSResult: ...


def make_cache_key(text: str, voice: str, rate: float) -> str:
    payload = f"{text.strip()}|{voice}|{rate:.2f}".encode()
    return hashlib.sha256(payload).hexdigest()[:32]


class CachedTTSService:
    """Wraps any TTSAdapter with an in-memory (text, voice, rate) cache."""

    def __init__(self, adapter: TTSAdapter) -> None:
        self._adapter = adapter
        self._cache: dict[str, TTSResult] = {}

    def synthesize(
        self, text: str, *, voice: str = "en-US-default", rate: float = 1.0
    ) -> TTSResult:
        key = make_cache_key(text, voice, rate)
        hit = self._cache.get(key)
        if hit is not None:
            return hit
        res = self._adapter.synthesize(text, voice=voice, rate=rate)
        self._cache[key] = res
        return res


class StubTTSAdapter:
    """STUB: delegates playback to browser Web Speech API until Piper/XTTS is mounted."""

    model_version = "tts-browser-fallback-stub@0.1.0"

    def synthesize(
        self, text: str, *, voice: str = "en-US-default", rate: float = 1.0
    ) -> TTSResult:
        return TTSResult(
            cache_key=make_cache_key(text, voice, rate),
            mode="browser_speech_api",
            text=text.strip(),
            voice=voice,
            rate=rate,
            model_version=self.model_version,
            audio_bytes=None,
        )
