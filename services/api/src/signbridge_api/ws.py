"""Live WebSocket endpoints (Section 10).

- WS /v1/live/transcribe-and-sign?sign_lang=PSL&src_lang=auto
  Accepts:
    - binary frames (16 kHz mono PCM audio chunks) -> routed to STT adapter (or honest stub notice)
    - JSON text frames:
        {"type": "caption", "text": "...", "final": true, "t_start": 0, "t_end": 2}
        {"type": "ping"}
  Sends:
    - {"type": "ready", "sign_language": "...", "stt_mode": "whisper"|"stub"}
    - {"type": "partial_caption"|"final_caption", "text": "...", "speaker_id": ...}
    - {"type": "sign_script", "script": {...}}
    - {"type": "degraded", "message": "..."}
    - {"type": "pong"}
    - {"type": "error", "detail": "..."}
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from pydantic import ValidationError

from signbridge_nlp.gloss import load_translator

from .config import Settings, get_settings

ws_router = APIRouter(prefix="/v1")


@ws_router.websocket("/live/transcribe-and-sign")
async def ws_transcribe_and_sign(
    websocket: WebSocket,
    sign_lang: Annotated[str, Query(pattern=r"^[A-Z]{2,5}$")] = "PSL",
    src_lang: Annotated[str, Query(max_length=16)] = "auto",
    settings: Settings = Depends(get_settings),
) -> None:
    await websocket.accept()
    try:
        translator = load_translator(
            sign_lang, Path(settings.rules_dir), Path(settings.lexicon_dir)
        )
    except FileNotFoundError:
        await websocket.send_json(
            {"type": "error", "detail": f"Unsupported sign language '{sign_lang}'."}
        )
        await websocket.close(code=1008)
        return

    await websocket.send_json(
        {
            "type": "ready",
            "sign_language": sign_lang.upper(),
            "source_lang": src_lang,
            "stt_mode": "stub",
            "disclaimer": (
                "Sign output is machine-generated and may contain mistakes. "
                "For medical, legal or emergency situations use a certified human interpreter."
            ),
        }
    )

    audio_notice_sent = False
    try:
        while True:
            msg = await websocket.receive()
            if msg["type"] == "websocket.disconnect":
                break
            if msg.get("bytes") is not None:
                # STUB: live streaming Whisper worker not attached in CPU dev mode.
                # Notify the client once honestly rather than silently dropping audio.
                if not audio_notice_sent:
                    audio_notice_sent = True
                    await websocket.send_json(
                        {
                            "type": "degraded",
                            "message": (
                                "Live server STT is in stub mode — use platform captions or "
                                "enable on-device STT."
                            ),
                        }
                    )
                continue

            raw_text = msg.get("text")
            if not raw_text:
                continue
            try:
                payload = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "detail": "Invalid JSON payload."})
                continue
            if not isinstance(payload, dict):
                await websocket.send_json({"type": "error", "detail": "Invalid message."})
                continue

            kind = payload.get("type")
            if kind == "ping":
                await websocket.send_json({"type": "pong"})
                continue

            if kind == "caption":
                text = str(payload.get("text", "")).strip()
                if not text:
                    continue
                is_final = bool(payload.get("final", True))
                speaker_id = payload.get("speaker_id")
                await websocket.send_json(
                    {
                        "type": "final_caption" if is_final else "partial_caption",
                        "text": text,
                        "speaker_id": speaker_id,
                    }
                )
                if is_final:
                    try:
                        script = translator.translate(
                            text,
                            source_lang=src_lang,
                            t_start=payload.get("t_start"),
                            t_end=payload.get("t_end"),
                            speaker_id=speaker_id,
                        )
                    except ValidationError:
                        await websocket.send_json(
                            {"type": "error", "detail": "Invalid caption timing or speaker."}
                        )
                        continue
                    await websocket.send_json(
                        {
                            "type": "sign_script",
                            "script": script.model_dump(mode="json", exclude_none=True),
                        }
                    )
            else:
                await websocket.send_json(
                    {"type": "error", "detail": f"Unknown message type '{kind}'."}
                )
    except WebSocketDisconnect:
        return
