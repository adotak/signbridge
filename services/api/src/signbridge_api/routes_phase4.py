"""Phase 4 routers: sign recognition (HTTP + WS), consent-gated corrections, and cached TTS."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect

from signbridge_recognition import (
    PrototypeLandmarkRecognizer,
    gloss_to_sentence,
    load_starter_vocab,
)
from signbridge_tts import CachedTTSService, StubTTSAdapter

from .config import Settings, get_settings
from .deps import DbSession
from .errors import ProblemError
from .models import AuditLog, RecognitionEvent
from .schemas import (
    RecognitionCorrectionIn,
    RecognitionCorrectionOut,
    RecognitionFramesIn,
    RecognitionOut,
    RecognitionPredictionOut,
    TTSIn,
    TTSOut,
)
from .security import CurrentPrincipal

SettingsDep = Annotated[Settings, Depends(get_settings)]
# The code becomes part of a file name, so only plain language codes are allowed.
SignLangQuery = Annotated[str, Query(pattern=r"^[A-Z]{2,5}$")]
MAX_LIVE_GLOSSES = 32

phase4 = APIRouter(prefix="/v1")
_tts_service = CachedTTSService(StubTTSAdapter())


@lru_cache(maxsize=8)
def _recognizer(sign_language: str, lexicon_dir: str) -> PrototypeLandmarkRecognizer:
    vocab = load_starter_vocab(Path(lexicon_dir), sign_language=sign_language, limit=250)
    weights = (
        Path(lexicon_dir).parent.parent
        / "ml"
        / "artifacts"
        / f"landmarks_{sign_language.lower()}.npz"
    )
    return PrototypeLandmarkRecognizer(
        vocab=vocab, weights_path=weights if weights.exists() else None
    )


@phase4.post("/sign-recognition/frames", response_model=RecognitionOut, tags=["recognition"])
def recognize_frames(body: RecognitionFramesIn, settings: SettingsDep) -> RecognitionOut:
    rec = _recognizer(body.sign_language.upper(), str(settings.lexicon_dir))
    res = rec.predict(body.frames, sign_language=body.sign_language, top_k=body.top_k)
    seq = [*body.history_glosses, *([res.predicted_gloss] if res.accepted else [])]
    sentence = gloss_to_sentence(seq, target_lang=body.target_lang)
    return RecognitionOut(
        predicted_gloss=res.predicted_gloss,
        accepted=res.accepted,
        top_k=[RecognitionPredictionOut(gloss=p.gloss, confidence=p.confidence) for p in res.top_k],
        sentence_text=sentence,
        latency_ms=res.latency_ms,
        model_version=res.model_version,
    )


@phase4.get("/sign-recognition/sample-frame", tags=["recognition"])
def sample_frame(
    settings: SettingsDep,
    gloss: Annotated[str, Query(min_length=1, max_length=120)] = "HELLO",
    sign_language: SignLangQuery = "PSL",
) -> dict[str, object]:
    """Return a clean synthetic landmark frame for `gloss` (demo/testing helper)."""
    rec = _recognizer(sign_language.upper(), str(settings.lexicon_dir))
    return {
        "gloss": gloss.upper(),
        "sign_language": sign_language.upper(),
        "frames": [rec.prototype_frame_for(gloss.upper())],
        "model_version": rec.model_version,
    }


@phase4.post(
    "/sign-recognition/corrections",
    response_model=RecognitionCorrectionOut,
    status_code=201,
    tags=["recognition", "privacy"],
)
def submit_correction(
    body: RecognitionCorrectionIn, session: DbSession, principal: CurrentPrincipal
) -> RecognitionCorrectionOut:
    """Store a user correction ONLY if explicit improvement consent is granted (Section 7.7)."""
    if not body.correction_consented:
        raise ProblemError(
            403,
            "Consent required",
            "Correction was not stored because improvement consent was not granted.",
        )
    row = RecognitionEvent(
        predicted_gloss=body.predicted_gloss,
        top_k=[p.model_dump() for p in body.top_k],
        sentence_text=body.sentence_text,
        confidence=body.confidence,
        user_correction=body.user_correction,
        correction_consented=True,
    )
    session.add(row)
    session.add(
        AuditLog(
            actor_id=str(principal.user_id),
            action="recognition.correction_stored",
            entity="recognition_event",
            entity_id=body.predicted_gloss,
        )
    )
    session.commit()
    return RecognitionCorrectionOut(
        stored=True,
        event_id=row.id,
        notice="Correction stored with explicit consent.",
    )


@phase4.post("/tts", response_model=TTSOut, tags=["tts"])
def synthesize_tts(body: TTSIn) -> TTSOut:
    res = _tts_service.synthesize(body.text, voice=body.voice, rate=body.rate)
    return TTSOut(
        cache_key=res.cache_key,
        mode=res.mode,
        text=res.text,
        voice=res.voice,
        rate=res.rate,
        model_version=res.model_version,
    )


@phase4.websocket("/live/recognize")
async def ws_live_recognize(
    websocket: WebSocket,
    sign_lang: SignLangQuery = "PSL",
    target_lang: Annotated[str, Query(pattern=r"^(en|ur|ps)$")] = "en",
    settings: Settings = Depends(get_settings),
) -> None:
    await websocket.accept()
    rec = _recognizer(sign_lang.upper(), str(settings.lexicon_dir))
    gloss_buffer: list[str] = []
    await websocket.send_json(
        {"type": "ready", "sign_language": sign_lang.upper(), "model_version": rec.model_version}
    )
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                msg = None
            if not isinstance(msg, dict):
                await websocket.send_json({"type": "error", "detail": "Invalid message."})
                continue
            kind = msg.get("type")
            if kind == "ping":
                await websocket.send_json({"type": "pong"})
                continue
            if kind == "clear":
                gloss_buffer.clear()
                continue
            if kind == "frames":
                frames = msg.get("frames") or []
                if not frames:
                    continue
                try:
                    res = rec.predict(frames, sign_language=sign_lang, top_k=5)
                except (TypeError, ValueError, IndexError):
                    await websocket.send_json({"type": "error", "detail": "Invalid frames."})
                    continue
                if res.accepted and gloss_buffer[-1:] != [res.predicted_gloss]:
                    gloss_buffer.append(res.predicted_gloss)
                    del gloss_buffer[:-MAX_LIVE_GLOSSES]
                sentence = gloss_to_sentence(gloss_buffer, target_lang=target_lang)
                await websocket.send_json(
                    {
                        "type": "gloss",
                        "predicted_gloss": res.predicted_gloss,
                        "accepted": res.accepted,
                        "top_k": [
                            {"gloss": p.gloss, "confidence": p.confidence} for p in res.top_k
                        ],
                        "latency_ms": res.latency_ms,
                        "model_version": res.model_version,
                    }
                )
                await websocket.send_json(
                    {"type": "sentence", "text": sentence, "glosses": gloss_buffer}
                )
    except WebSocketDisconnect:
        return
