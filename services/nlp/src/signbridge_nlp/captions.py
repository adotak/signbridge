"""WebVTT and SRT caption parser (Section 7.2)."""

from __future__ import annotations

import re
from dataclasses import dataclass

TIMESTAMP_RE = re.compile(
    r"(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})"
)
VOICE_TAG_RE = re.compile(r"^<v\s+([^>]+)>(.*)$", re.DOTALL)
HTML_TAG_RE = re.compile(r"<[^>]+>")


@dataclass(frozen=True)
class CaptionCue:
    t_start: float
    t_end: float
    text: str
    speaker: str | None = None


def _to_seconds(h: str | None, m: str, s: str, ms: str) -> float:
    return int(h or 0) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000.0


def parse_captions(raw: str) -> list[CaptionCue]:
    """Parse WebVTT or SRT text into timed CaptionCues."""
    lines = raw.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff").split("\n")
    cues: list[CaptionCue] = []
    i = 0
    n = len(lines)
    while i < n:
        line = lines[i].strip()
        m = TIMESTAMP_RE.search(line)
        if not m:
            i += 1
            continue
        t_start = _to_seconds(m.group(1), m.group(2), m.group(3), m.group(4))
        t_end = _to_seconds(m.group(5), m.group(6), m.group(7), m.group(8))
        i += 1
        text_lines: list[str] = []
        while i < n and lines[i].strip() != "":
            text_lines.append(lines[i].strip())
            i += 1
        joined = " ".join(text_lines).strip()
        if not joined:
            continue
        speaker: str | None = None
        vm = VOICE_TAG_RE.match(joined)
        if vm:
            speaker = vm.group(1).strip()
            joined = vm.group(2).strip()
        clean = HTML_TAG_RE.sub("", joined).strip()
        if clean:
            cues.append(
                CaptionCue(
                    t_start=round(t_start, 3),
                    t_end=round(max(t_end, t_start), 3),
                    text=clean,
                    speaker=speaker,
                )
            )
    return cues
