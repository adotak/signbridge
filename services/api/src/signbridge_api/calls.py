"""Phase 3: Live video call rooms, LiveKit token minting, and WebSocket room relay (Section 7.6).

Design:
- Sends tiny `SignScript` + caption JSON over data channel / WebSocket (never rendered avatar
  video), so every client renders with its own avatar, skin tone, speed, and sign language.
- Supports LiveKit SFU tokens when `SIGNBRIDGE_LIVEKIT_*` env vars are configured, and falls back
  transparently to the built-in WebSocket room relay + WebRTC signaling in dev/self-hosted mode.
"""

from __future__ import annotations

import contextlib
import json
import math
import time
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect

from signbridge_nlp.gloss import RuleBasedTranslator, load_translator

from .config import Settings, get_settings
from .errors import ProblemError
from .schemas import CallRoomCreateIn, CallRoomOut, CallTokenIn, CallTokenOut

SettingsDep = Annotated[Settings, Depends(get_settings)]

calls_router = APIRouter(prefix="/v1/calls", tags=["calls"])

# Distinct issuer: a login token can't join a call, and a call token can't act as a login.
CALL_TOKEN_ISSUER = "signbridge-call"  # noqa: S105
CALL_TOKEN_TTL = timedelta(hours=2)
WS_POLICY_VIOLATION = 1008
WS_REPLACED = 4001  # the same participant connected again from somewhere else

SPEAKER_COLORS = [
    "#0b4f9c",
    "#8a2be2",
    "#0e7c47",
    "#b45309",
    "#be123c",
    "#0f766e",
]


@dataclass
class ParticipantState:
    participant_id: str
    display_name: str
    role: str
    color: str
    consent_granted: bool
    sign_language: str
    ws: WebSocket


@dataclass
class RoomState:
    room_id: str
    title: str
    sign_language: str
    participants: dict[str, ParticipantState] = field(default_factory=dict)
    color_idx: int = 0
    last_active: float = field(default_factory=time.monotonic)

    def next_color(self) -> str:
        c = SPEAKER_COLORS[self.color_idx % len(SPEAKER_COLORS)]
        self.color_idx += 1
        return c


_ROOMS: dict[str, RoomState] = {}
EMPTY_ROOM_TTL_S = 2 * 60 * 60  # as long as a call token stays valid
_TRANSLATORS: dict[str, RuleBasedTranslator] = {}


def _get_translator(sign_language: str, settings: Settings) -> RuleBasedTranslator:
    code = sign_language.upper()
    if code not in _TRANSLATORS:
        _TRANSLATORS[code] = load_translator(
            code, Path(settings.rules_dir), Path(settings.lexicon_dir)
        )
    return _TRANSLATORS[code]


def _prune_empty_rooms() -> None:
    """Forget rooms nobody has used for a while, so abandoned rooms don't pile up in memory."""
    cutoff = time.monotonic() - EMPTY_ROOM_TTL_S
    for room_id, room in list(_ROOMS.items()):
        if not room.participants and room.last_active < cutoff:
            del _ROOMS[room_id]


def _sent_at_ms(value: object) -> int:
    """The sender's timestamp, or the current time if it isn't a usable number."""
    if isinstance(value, int | float) and math.isfinite(value) and value > 0:
        return int(value)
    return int(time.time() * 1000)


def _get_or_create_room(room_id: str, sign_language: str = "PSL") -> RoomState:
    _prune_empty_rooms()
    room = _ROOMS.get(room_id)
    if room is None:
        room = RoomState(room_id=room_id, title=f"Room {room_id}", sign_language=sign_language)
        _ROOMS[room_id] = room
    return room


def _mint_livekit_token(
    settings: Settings, room_id: str, participant_id: str, display_name: str
) -> str:
    now = datetime.now(UTC)
    payload = {
        "iss": settings.livekit_api_key,
        "sub": participant_id,
        "name": display_name,
        "iat": int(now.timestamp()),
        "nbf": int(now.timestamp()),
        "exp": int((now + timedelta(hours=2)).timestamp()),
        "video": {
            "roomJoin": True,
            "room": room_id,
            "canPublish": True,
            "canSubscribe": True,
            "canPublishData": True,
        },
    }
    return jwt.encode(payload, settings.livekit_api_secret or "", algorithm="HS256")


def _mint_ws_token(settings: Settings, room_id: str, participant_id: str, body: CallTokenIn) -> str:
    payload = {
        "iss": CALL_TOKEN_ISSUER,
        "sub": participant_id,
        "room": room_id,
        "name": body.display_name,
        "role": body.role,
        "exp": int((datetime.now(UTC) + CALL_TOKEN_TTL).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def _verify_ws_token(settings: Settings, room_id: str, token: str) -> dict[str, str] | None:
    """Return the token's claims, or None if it is invalid, expired, or for another room."""
    try:
        claims: dict[str, str] = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            issuer=CALL_TOKEN_ISSUER,
            options={"require": ["exp", "iss", "sub", "room", "name", "role"]},
        )
    except jwt.PyJWTError:
        return None
    return claims if claims["room"] == room_id else None


@calls_router.post("/rooms", response_model=CallRoomOut, status_code=201)
def create_room(body: CallRoomCreateIn, settings: SettingsDep) -> CallRoomOut:
    try:
        _get_translator(body.sign_language, settings)
    except FileNotFoundError as exc:
        raise ProblemError(
            422, "Unsupported sign language", f"'{body.sign_language}' is not supported."
        ) from exc

    _prune_empty_rooms()
    room_id = uuid.uuid4().hex[:8]
    room = RoomState(room_id=room_id, title=body.title, sign_language=body.sign_language.upper())
    _ROOMS[room_id] = room
    has_lk = bool(settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret)
    return CallRoomOut(
        room_id=room.room_id,
        title=room.title,
        sign_language=room.sign_language,
        transport="livekit" if has_lk else "ws_relay",
        livekit_url=settings.livekit_url if has_lk else None,
    )


@calls_router.get("/rooms/{room_id}", response_model=CallRoomOut)
def get_room(room_id: str, settings: SettingsDep) -> CallRoomOut:
    room = _ROOMS.get(room_id)
    if room is None:
        raise ProblemError(404, "Not found", f"Call room '{room_id}' does not exist.")
    has_lk = bool(settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret)
    return CallRoomOut(
        room_id=room.room_id,
        title=room.title,
        sign_language=room.sign_language,
        transport="livekit" if has_lk else "ws_relay",
        livekit_url=settings.livekit_url if has_lk else None,
    )


@calls_router.post("/rooms/{room_id}/token", response_model=CallTokenOut)
def issue_call_token(
    room_id: str, body: CallTokenIn, settings: SettingsDep
) -> CallTokenOut:
    if not body.consent_granted:
        raise ProblemError(
            403,
            "Consent required",
            "Explicit processing consent is required before joining a SignBridge call.",
        )
    _get_or_create_room(room_id)
    participant_id = f"p_{uuid.uuid4().hex[:8]}"
    has_lk = bool(settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret)
    ws_token = _mint_ws_token(settings, room_id, participant_id, body)
    token = (
        _mint_livekit_token(settings, room_id, participant_id, body.display_name)
        if has_lk
        else ws_token
    )
    return CallTokenOut(
        room_id=room_id,
        participant_id=participant_id,
        transport="livekit" if has_lk else "ws_relay",
        token=token,
        ws_token=ws_token,
        ws_url=f"/v1/calls/{room_id}/ws",
        livekit_url=settings.livekit_url if has_lk else None,
    )


def _remove_participant(room: RoomState, participant: ParticipantState) -> None:
    """Remove this connection only, never a newer one that reuses the same participant id."""
    if room.participants.get(participant.participant_id) is participant:
        del room.participants[participant.participant_id]
        room.last_active = time.monotonic()


async def _broadcast(
    room: RoomState, payload: dict[str, object], exclude: str | None = None
) -> None:
    stale: list[ParticipantState] = []
    for pid, p in list(room.participants.items()):
        if exclude and pid == exclude:
            continue
        try:
            await p.ws.send_json(payload)
        except Exception:
            stale.append(p)
    for p in stale:
        _remove_participant(room, p)


def _participants_snapshot(room: RoomState) -> list[dict[str, object]]:
    return [
        {
            "participant_id": p.participant_id,
            "display_name": p.display_name,
            "role": p.role,
            "color": p.color,
            "consent_granted": p.consent_granted,
            "sign_language": p.sign_language,
        }
        for p in room.participants.values()
    ]


@calls_router.websocket("/{room_id}/ws")
async def call_room_ws(
    websocket: WebSocket,
    room_id: str,
    token: str = "",
    sign_lang: Annotated[str, Query(pattern=r"^[A-Z]{2,5}$")] = "PSL",
    settings: Settings = Depends(get_settings),
) -> None:
    """Join a call. Who you are comes only from the signed token, never from the URL.

    Tokens are issued by POST /rooms/{room_id}/token, which requires explicit consent.
    """
    await websocket.accept()
    claims = _verify_ws_token(settings, room_id, token)
    if claims is None:
        await websocket.send_json(
            {"type": "error", "detail": "Call token is missing, invalid or expired."}
        )
        await websocket.close(code=WS_POLICY_VIOLATION)
        return

    pid = claims["sub"]
    room = _get_or_create_room(room_id, sign_lang)
    previous = room.participants.get(pid)
    color = previous.color if previous else room.next_color()
    participant = ParticipantState(
        participant_id=pid,
        display_name=claims["name"],
        role=claims["role"],
        color=color,
        consent_granted=True,
        sign_language=sign_lang,
        ws=websocket,
    )
    room.participants[pid] = participant
    if previous is not None:
        # Reconnect: drop the old connection, which may already be dead.
        with contextlib.suppress(Exception):
            await previous.ws.close(code=WS_REPLACED)

    await websocket.send_json(
        {
            "type": "room_joined",
            "room_id": room.room_id,
            "participant_id": pid,
            "color": color,
            "machine_translation_notice": (
                "Machine translation is active in this call. Sign output is assistive and may "
                "contain mistakes."
            ),
            "participants": _participants_snapshot(room),
        }
    )
    await _broadcast(
        room,
        {"type": "participants", "participants": _participants_snapshot(room)},
        exclude=pid,
    )

    try:
        while True:
            raw = await websocket.receive_text()
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "detail": "Invalid JSON."})
                continue

            if not isinstance(msg, dict):
                await websocket.send_json({"type": "error", "detail": "Invalid message."})
                continue

            kind = msg.get("type")
            if kind == "ping":
                await websocket.send_json({"type": "pong", "ts": time.time()})
                continue

            if kind == "set_consent":
                granted = bool(msg.get("granted", False))
                participant.consent_granted = granted
                await _broadcast(
                    room,
                    {"type": "participants", "participants": _participants_snapshot(room)},
                )
                continue

            if kind == "speech_caption":
                if not participant.consent_granted:
                    await websocket.send_json(
                        {"type": "error", "detail": "Consent opted out; speech not translated."}
                    )
                    continue
                text = str(msg.get("text", "")).strip()
                if not text:
                    continue
                is_final = bool(msg.get("final", True))
                t_sent_ms = _sent_at_ms(msg.get("t_sent_ms"))

                # Translate per target sign language requested by listeners in the room.
                target_langs = {p.sign_language for p in room.participants.values()}
                scripts_by_lang: dict[str, dict[str, object]] = {}
                if is_final:
                    for lang in target_langs:
                        try:
                            tr = _get_translator(lang, settings)
                        except FileNotFoundError:
                            tr = _get_translator("PSL", settings)
                        scripts_by_lang[lang] = tr.translate(
                            text,
                            source_lang=str(msg.get("lang", "en")),
                            speaker_id=pid,
                        ).model_dump(mode="json", exclude_none=True)

                await _broadcast(
                    room,
                    {
                        "type": "sign_turn",
                        "speaker_id": pid,
                        "speaker_name": participant.display_name,
                        "speaker_color": participant.color,
                        "text": text,
                        "final": is_final,
                        "t_sent_ms": t_sent_ms,
                        "scripts_by_lang": scripts_by_lang,
                    },
                )
                continue

            if kind == "sign_message":
                # Reverse direction: Deaf participant signs -> gloss/text + optional TTS
                text = str(msg.get("text", "")).strip()
                gloss = str(msg.get("gloss", "")).strip()
                if not text and not gloss:
                    continue
                await _broadcast(
                    room,
                    {
                        "type": "signer_utterance",
                        "speaker_id": pid,
                        "speaker_name": participant.display_name,
                        "speaker_color": participant.color,
                        "gloss": gloss,
                        "text": text or gloss,
                        "speak_tts": bool(msg.get("speak_tts", True)),
                    },
                )
                continue

            if kind in ("rtc_offer", "rtc_answer", "rtc_ice"):
                target = str(msg.get("target_id", ""))
                dest = room.participants.get(target)
                if dest is not None:
                    # The peer may have just dropped; that must not end the sender's call.
                    with contextlib.suppress(Exception):
                        await dest.ws.send_json({**msg, "from_id": pid})
                continue

            await websocket.send_json({"type": "error", "detail": f"Unknown message '{kind}'."})
    except WebSocketDisconnect:
        pass
    finally:
        _remove_participant(room, participant)
        await _broadcast(
            room,
            {"type": "participants", "participants": _participants_snapshot(room)},
        )
