"""API request/response schemas (Pydantic v2)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, SecretStr, field_validator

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


class SignupRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: SecretStr = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=1, max_length=120)
    locale: str = Field(default="en", pattern=r"^[a-z]{2}(-[A-Z]{2})?$")

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip()
        if "@" not in value or value.startswith("@") or value.endswith("@"):
            raise ValueError("Enter a valid email address.")
        return value


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: SecretStr = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        value = value.strip()
        if "@" not in value or value.startswith("@") or value.endswith("@"):
            raise ValueError("Enter a valid email address.")
        return value


class SignupResponse(BaseModel):
    user_id: uuid.UUID
    email: str | None
    confirmation_required: bool
    access_token: str | None = None
    expires_in: int | None = None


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
    token: str  # LiveKit token when transport is "livekit", otherwise same as ws_token
    ws_token: str  # required as ?token= on ws_url
    ws_url: str
    livekit_url: str | None = None


class RecognitionMatchIn(BaseModel):
    sign_language: str = Field(default="PSL", pattern=r"^[A-Z]{2,5}$")
    target_lang: Literal["en", "ur", "ps"] = "en"
    # Computed on the device by `@signbridge/recognition`; video and landmarks are never sent.
    descriptor: list[FiniteFloat] = Field(min_length=672, max_length=672)
    history_glosses: list[str] = Field(default_factory=list, max_length=32)
    top_k: int = Field(default=5, ge=1, le=10)


class RecognitionPredictionOut(BaseModel):
    gloss: str
    confidence: float


class RecognitionOut(BaseModel):
    predicted_gloss: str
    accepted: bool  # False = low-confidence guess, left out of sentence_text
    top_k: list[RecognitionPredictionOut]
    sentence_text: str
    latency_ms: float
    model_version: str


class RecognitionCorrectionIn(BaseModel):
    predicted_gloss: str = Field(min_length=1, max_length=120)
    top_k: list[RecognitionPredictionOut] = Field(default_factory=list)
    sentence_text: str | None = Field(default=None, max_length=500)
    confidence: float = Field(ge=0.0, le=1.0)
    user_correction: str = Field(min_length=1, max_length=120)
    correction_consented: bool


class RecognitionCorrectionOut(BaseModel):
    stored: bool
    event_id: uuid.UUID | None = None
    notice: str


class TTSIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)
    voice: str = Field(default="en-US-default", max_length=64)
    rate: float = Field(default=1.0, ge=0.5, le=2.0)


class TTSOut(BaseModel):
    cache_key: str
    mode: Literal["audio_wav", "browser_speech_api"]
    text: str
    voice: str
    rate: float
    model_version: str
