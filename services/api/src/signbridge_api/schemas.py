"""API request/response schemas (Pydantic v2)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field

from .models import ConsentType, ReviewTargetType


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    database: Literal["ok", "error"]
    env: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    expires_in: int
    user_id: uuid.UUID
    guest: bool


class GuestRequest(BaseModel):
    locale: str = Field(default="en", pattern=r"^[a-z]{2}(-[A-Z]{2})?$")


class Me(BaseModel):
    user_id: uuid.UUID
    role: str
    guest: bool
    display_name: str
    locale: str


class FeatureFlagOut(BaseModel):
    key: str
    enabled: bool


class SignLanguageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    code: str
    name: str
    region: str
    fingerspelling_set: str
    status: str


class SignOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    sign_language: str
    gloss: str
    lemma: str
    pos: str | None
    definition: str | None
    category: str | None
    status: str


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    limit: int
    offset: int


class PreferencesIn(BaseModel):
    sign_language: str | None = Field(default=None, pattern=r"^[A-Z]{2,5}$")
    caption_font_size: int | None = Field(default=None, ge=12, le=96)
    caption_contrast_mode: Literal["high", "standard", "inverted"] | None = None
    avatar_speed: float | None = Field(default=None, ge=0.5, le=1.5)
    avatar_position: dict[str, str | int | float] | None = None
    haptics_enabled: bool | None = None
    private_mode: bool | None = None
    tts_voice_id: str | None = None
    ui_language: Literal["en", "ur", "ps"] | None = None
    name_alert_text: str | None = Field(default=None, max_length=120)


class PreferencesOut(BaseModel):
    sign_language: str | None
    caption_font_size: int
    caption_contrast_mode: str
    avatar_speed: float
    avatar_position: dict[str, str | int | float]
    haptics_enabled: bool
    private_mode: bool
    tts_voice_id: str | None
    ui_language: str
    name_alert_text: str | None
    updated_at: datetime


class ConsentIn(BaseModel):
    type: ConsentType
    granted: bool
    version: str = Field(default="1.0", max_length=20)


class ConsentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    type: ConsentType
    granted: bool
    version: str
    granted_at: datetime
    revoked_at: datetime | None


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    sign_language: str = Field(default="PSL", pattern=r"^[A-Z]{2,5}$")
    source_lang: str = Field(default="en", max_length=16)
    t_start: float | None = Field(default=None, ge=0.0)
    t_end: float | None = Field(default=None, ge=0.0)
    speaker_id: str | None = Field(default=None, max_length=40)


class CaptionCueOut(BaseModel):
    t_start: float
    t_end: float
    text: str
    speaker: str | None = None


class MediaProcessIn(BaseModel):
    sign_language: str = Field(default="PSL", pattern=r"^[A-Z]{2,5}$")
    source_lang: str = Field(default="en", max_length=16)
    source_url: str | None = Field(default=None, max_length=1024)
    captions_text: str | None = Field(default=None, max_length=500_000)
    title: str | None = Field(default=None, max_length=200)


class MediaJobOut(BaseModel):
    job_id: str
    status: Literal["ready", "needs_captions"]
    fingerprint: str
    sign_language: str
    cues: list[CaptionCueOut]
    sign_scripts: list[dict[str, object]]
    notice: str | None = None


class ReviewIn(BaseModel):
    target_type: ReviewTargetType
    target_id: str = Field(min_length=1, max_length=120)
    rating_understandable: int = Field(ge=1, le=5)
    rating_natural: int = Field(ge=1, le=5)
    error_tag: (
        Literal["handshape", "location", "movement", "nms", "timing", "wrong_gloss", "other"]
        | None
    ) = None
    comment: str | None = Field(default=None, max_length=1000)


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    target_type: ReviewTargetType
    target_id: str
    rating_understandable: int
    rating_natural: int
    error_tag: str | None
    comment: str | None
    created_at: datetime


class CallRoomCreateIn(BaseModel):
    title: str = Field(default="SignBridge Call", min_length=1, max_length=120)
    sign_language: str = Field(default="PSL", pattern=r"^[A-Z]{2,5}$")


class CallRoomOut(BaseModel):
    room_id: str
    title: str
    sign_language: str
    transport: Literal["livekit", "ws_relay"]
    livekit_url: str | None = None


class CallTokenIn(BaseModel):
    display_name: str = Field(default="Participant", min_length=1, max_length=60)
    role: Literal["deaf_signer", "hard_of_hearing", "hearing"] = "deaf_signer"
    consent_granted: bool = False


class CallTokenOut(BaseModel):
    room_id: str
    participant_id: str
    transport: Literal["livekit", "ws_relay"]
    token: str
    ws_url: str
    livekit_url: str | None = None
