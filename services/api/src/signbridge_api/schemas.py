"""API request/response schemas (Pydantic v2)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field

from .models import ConsentType


class Health(BaseModel):
    status: Literal["ok", "degraded"]
    version: str
    database: Literal["ok", "error"]
    env: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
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


class Page(BaseModel, Generic[T]):  # noqa: UP046 (keep 3.11 compatible)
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
