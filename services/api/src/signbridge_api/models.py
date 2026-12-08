"""ORM models for the Section 9 tables (Phase 0 subset).

Types are portable: JSONB / VECTOR on PostgreSQL, JSON fallbacks on SQLite (tests only).
The canonical PostgreSQL schema is the Alembic migration in `alembic/versions/`.
"""

from __future__ import annotations

import enum
import uuid
from datetime import UTC, datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")
EMBEDDING_DIM = 768
EmbeddingType = JSON().with_variant(Vector(EMBEDDING_DIM), "postgresql")


def utcnow() -> datetime:
    return datetime.now(UTC)


class UserRole(enum.StrEnum):
    user = "user"
    reviewer = "reviewer"
    admin = "admin"
    developer = "developer"


class ConsentType(enum.StrEnum):
    mic = "mic"
    camera = "camera"
    recording = "recording"
    data_improvement = "data_improvement"
    analytics = "analytics"


class SignStatus(enum.StrEnum):
    draft = "draft"
    in_review = "in_review"
    validated = "validated"
    deprecated = "deprecated"


class SessionMode(enum.StrEnum):
    video = "video"
    call = "call"
    ar = "ar"
    counter = "counter"
    upload = "upload"


def _enum(e: type[enum.Enum], name: str) -> Enum:
    return Enum(e, name=name, values_callable=lambda x: [m.value for m in x])


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str | None] = mapped_column(String(320), unique=True)
    display_name: Mapped[str] = mapped_column(String(120), default="Guest")
    auth_provider: Mapped[str] = mapped_column(String(40), default="guest")
    role: Mapped[UserRole] = mapped_column(_enum(UserRole, "user_role"), default=UserRole.user)
    locale: Mapped[str] = mapped_column(String(16), default="en")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class SignLanguage(Base):
    __tablename__ = "sign_languages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(8), unique=True)
    name: Mapped[str] = mapped_column(String(120))
    region: Mapped[str] = mapped_column(String(120))
    fingerspelling_set: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(20), default="active")


class UserPreferences(Base):
    __tablename__ = "user_preferences"
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    sign_language_id: Mapped[int | None] = mapped_column(ForeignKey("sign_languages.id"))
    caption_font_size: Mapped[int] = mapped_column(Integer, default=24)
    caption_contrast_mode: Mapped[str] = mapped_column(String(20), default="high")
    avatar_id: Mapped[str | None] = mapped_column(String(64))
    avatar_speed: Mapped[float] = mapped_column(Float, default=1.0)
    avatar_position: Mapped[dict[str, Any]] = mapped_column(
        JSONType, default=lambda: {"corner": "bottom-right"}
    )
    haptics_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    private_mode: Mapped[bool] = mapped_column(Boolean, default=False)
    tts_voice_id: Mapped[str | None] = mapped_column(String(64))
    ui_language: Mapped[str] = mapped_column(String(8), default="en")
    name_alert_text: Mapped[str | None] = mapped_column(String(120))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )


class Consent(Base):
    __tablename__ = "consents"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[ConsentType] = mapped_column(_enum(ConsentType, "consent_type"))
    granted: Mapped[bool] = mapped_column(Boolean)
    version: Mapped[str] = mapped_column(String(20))
    granted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Sign(Base):
    __tablename__ = "signs"
    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # e.g. psl_00231
    sign_language_id: Mapped[int] = mapped_column(ForeignKey("sign_languages.id"))
    gloss: Mapped[str] = mapped_column(String(120))
    lemma: Mapped[str] = mapped_column(String(120))
    pos: Mapped[str | None] = mapped_column(String(20))
    definition: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str | None] = mapped_column(String(40))
    handshape: Mapped[str | None] = mapped_column(String(40))
    location: Mapped[str | None] = mapped_column(String(40))
    movement: Mapped[str | None] = mapped_column(String(40))
    orientation: Mapped[str | None] = mapped_column(String(40))
    two_handed: Mapped[bool | None] = mapped_column(Boolean)
    dialect_tag: Mapped[str | None] = mapped_column(String(40))
    status: Mapped[SignStatus] = mapped_column(_enum(SignStatus, "sign_status"))
    embedding: Mapped[Any | None] = mapped_column(EmbeddingType)
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    validated_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SignClip(Base):
    __tablename__ = "sign_clips"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    sign_id: Mapped[str] = mapped_column(ForeignKey("signs.id", ondelete="CASCADE"))
    avatar_rig_version: Mapped[str] = mapped_column(String(20))
    storage_key: Mapped[str] = mapped_column(String(512))
    duration_ms: Mapped[int] = mapped_column(Integer)
    format: Mapped[str] = mapped_column(String(20))
    checksum: Mapped[str] = mapped_column(String(128))
    quality_score: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SignSession(Base):
    __tablename__ = "sessions"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    mode: Mapped[SessionMode] = mapped_column(_enum(SessionMode, "session_mode"))
    source_lang: Mapped[str] = mapped_column(String(16))
    sign_language_id: Mapped[int] = mapped_column(ForeignKey("sign_languages.id"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    device_info: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    edge_or_cloud: Mapped[str] = mapped_column(String(10), default="cloud")
    model_versions: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)


class Transcript(Base):
    __tablename__ = "transcripts"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    speaker_label: Mapped[str | None] = mapped_column(String(40))
    t_start_ms: Mapped[int] = mapped_column(Integer)
    t_end_ms: Mapped[int] = mapped_column(Integer)
    text: Mapped[str] = mapped_column(Text)
    lang: Mapped[str] = mapped_column(String(16))
    confidence: Mapped[float | None] = mapped_column(Float)


class SignScriptRow(Base):
    __tablename__ = "sign_scripts"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    transcript_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transcripts.id", ondelete="CASCADE")
    )
    script: Mapped[dict[str, Any]] = mapped_column(JSONType)
    rules_version: Mapped[str] = mapped_column(String(40))
    model_version: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class FeatureFlag(Base):
    __tablename__ = "feature_flags"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    rollout_percent: Mapped[int] = mapped_column(Integer, default=0)
    audience: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)


class MediaCache(Base):
    __tablename__ = "media_cache"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    fingerprint: Mapped[str] = mapped_column(String(128), unique=True)
    source_url_hash: Mapped[str | None] = mapped_column(String(128))
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    caption_track_ref: Mapped[str | None] = mapped_column(String(512))
    sign_timeline_ref: Mapped[str | None] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class ReviewTargetType(enum.StrEnum):
    sign = "sign"
    clip = "clip"
    translation = "translation"
    recognition = "recognition"


class AuditLog(Base):
    __tablename__ = "audit_log"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str | None] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(60))
    entity_id: Mapped[str | None] = mapped_column(String(64))
    meta: Mapped[dict[str, Any]] = mapped_column(JSONType, default=dict)
    ts: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    reviewer_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    target_type: Mapped[ReviewTargetType] = mapped_column(
        _enum(ReviewTargetType, "review_target_type")
    )
    target_id: Mapped[str] = mapped_column(String(120))
    rating_understandable: Mapped[int] = mapped_column(Integer)
    rating_natural: Mapped[int] = mapped_column(Integer)
    error_tag: Mapped[str | None] = mapped_column(String(40))
    comment: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RecognitionEvent(Base):
    __tablename__ = "recognition_events"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    session_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("sessions.id", ondelete="SET NULL")
    )
    predicted_gloss: Mapped[str] = mapped_column(String(120))
    top_k: Mapped[list[dict[str, Any]]] = mapped_column(JSONType, default=list)
    sentence_text: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[float] = mapped_column(Float)
    user_correction: Mapped[str | None] = mapped_column(Text)
    correction_consented: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
