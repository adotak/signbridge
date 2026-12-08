"""Phase 0 initial schema (Section 9 subset) with pgvector.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-07
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql as pg

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None

user_role = pg.ENUM("user", "reviewer", "admin", "developer", name="user_role", create_type=False)
consent_type = pg.ENUM(
    "mic", "camera", "recording", "data_improvement", "analytics",
    name="consent_type", create_type=False,
)
sign_status = pg.ENUM(
    "draft", "in_review", "validated", "deprecated", name="sign_status", create_type=False
)
session_mode = pg.ENUM(
    "video", "call", "ar", "counter", "upload", name="session_mode", create_type=False
)
TZ = sa.DateTime(timezone=True)
NOW = sa.text("now()")


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    bind = op.get_bind()
    online = not op.get_context().as_sql
    for enum in (user_role, consent_type, sign_status, session_mode):
        enum.create(bind, checkfirst=online)

    op.create_table(
        "users",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("email", sa.String(320), unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("auth_provider", sa.String(40), nullable=False),
        sa.Column("role", user_role, nullable=False, server_default="user"),
        sa.Column("locale", sa.String(16), nullable=False, server_default="en"),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
        sa.Column("deleted_at", TZ),
    )
    op.create_table(
        "sign_languages",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(8), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("region", sa.String(120), nullable=False),
        sa.Column("fingerspelling_set", sa.String(40), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
    )
    op.create_table(
        "user_preferences",
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("sign_language_id", sa.Integer, sa.ForeignKey("sign_languages.id")),
        sa.Column("caption_font_size", sa.Integer, nullable=False, server_default="24"),
        sa.Column("caption_contrast_mode", sa.String(20), nullable=False, server_default="high"),
        sa.Column("avatar_id", sa.String(64)),
        sa.Column("avatar_speed", sa.Float, nullable=False, server_default="1.0"),
        sa.Column("avatar_position", pg.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("haptics_enabled", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("private_mode", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("tts_voice_id", sa.String(64)),
        sa.Column("ui_language", sa.String(8), nullable=False, server_default="en"),
        sa.Column("name_alert_text", sa.String(120)),
        sa.Column("updated_at", TZ, nullable=False, server_default=NOW),
    )
    op.create_table(
        "consents",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("type", consent_type, nullable=False),
        sa.Column("granted", sa.Boolean, nullable=False),
        sa.Column("version", sa.String(20), nullable=False),
        sa.Column("granted_at", TZ, nullable=False, server_default=NOW),
        sa.Column("revoked_at", TZ),
    )
    op.create_index("ix_consents_user_type", "consents", ["user_id", "type"])
    op.create_table(
        "signs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("sign_language_id", sa.Integer, sa.ForeignKey("sign_languages.id"), nullable=False),
        sa.Column("gloss", sa.String(120), nullable=False),
        sa.Column("lemma", sa.String(120), nullable=False),
        sa.Column("pos", sa.String(20)),
        sa.Column("definition", sa.Text),
        sa.Column("category", sa.String(40)),
        sa.Column("handshape", sa.String(40)),
        sa.Column("location", sa.String(40)),
        sa.Column("movement", sa.String(40)),
        sa.Column("orientation", sa.String(40)),
        sa.Column("two_handed", sa.Boolean),
        sa.Column("dialect_tag", sa.String(40)),
        sa.Column("status", sign_status, nullable=False, server_default="draft"),
        sa.Column("embedding", Vector(768)),
        sa.Column("created_by", sa.Uuid, sa.ForeignKey("users.id")),
        sa.Column("validated_by", sa.Uuid, sa.ForeignKey("users.id")),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
    )
    op.create_index("ix_signs_lang_gloss", "signs", ["sign_language_id", "gloss"])
    op.create_index("ix_signs_lang_lemma", "signs", ["sign_language_id", "lemma"])
    op.execute(
        "CREATE INDEX ix_signs_embedding_hnsw ON signs USING hnsw (embedding vector_cosine_ops)"
    )
    op.create_table(
        "sign_clips",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("sign_id", sa.String(64), sa.ForeignKey("signs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("avatar_rig_version", sa.String(20), nullable=False),
        sa.Column("storage_key", sa.String(512), nullable=False),
        sa.Column("duration_ms", sa.Integer, nullable=False),
        sa.Column("format", sa.String(20), nullable=False),
        sa.Column("checksum", sa.String(128), nullable=False),
        sa.Column("quality_score", sa.Float),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
    )
    op.create_index("ix_sign_clips_sign", "sign_clips", ["sign_id"])
    op.create_table(
        "sessions",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("mode", session_mode, nullable=False),
        sa.Column("source_lang", sa.String(16), nullable=False),
        sa.Column("sign_language_id", sa.Integer, sa.ForeignKey("sign_languages.id"), nullable=False),
        sa.Column("started_at", TZ, nullable=False, server_default=NOW),
        sa.Column("ended_at", TZ),
        sa.Column("device_info", pg.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("edge_or_cloud", sa.String(10), nullable=False, server_default="cloud"),
        sa.Column("model_versions", pg.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
    )
    op.create_table(
        "transcripts",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("session_id", sa.Uuid, sa.ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False),
        sa.Column("speaker_label", sa.String(40)),
        sa.Column("t_start_ms", sa.Integer, nullable=False),
        sa.Column("t_end_ms", sa.Integer, nullable=False),
        sa.Column("text", sa.Text, nullable=False),
        sa.Column("lang", sa.String(16), nullable=False),
        sa.Column("confidence", sa.Float),
    )
    op.create_index("ix_transcripts_session_t", "transcripts", ["session_id", "t_start_ms"])
    op.create_table(
        "sign_scripts",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("transcript_id", sa.Uuid, sa.ForeignKey("transcripts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("script", pg.JSONB, nullable=False),
        sa.Column("rules_version", sa.String(40), nullable=False),
        sa.Column("model_version", sa.String(80)),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
    )
    op.execute("CREATE INDEX ix_sign_scripts_script_gin ON sign_scripts USING gin (script jsonb_path_ops)")
    op.create_table(
        "feature_flags",
        sa.Column("key", sa.String(80), primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("rollout_percent", sa.Integer, nullable=False, server_default="0"),
        sa.Column("audience", pg.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.CheckConstraint("rollout_percent BETWEEN 0 AND 100", name="ck_flags_rollout"),
    )
    op.create_table(
        "media_cache",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("fingerprint", sa.String(128), nullable=False, unique=True),
        sa.Column("source_url_hash", sa.String(128)),
        sa.Column("duration_ms", sa.Integer),
        sa.Column("caption_track_ref", sa.String(512)),
        sa.Column("sign_timeline_ref", sa.String(512)),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
        sa.Column("last_used_at", TZ, nullable=False, server_default=NOW),
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("actor_id", sa.String(64)),
        sa.Column("action", sa.String(60), nullable=False),
        sa.Column("entity", sa.String(60), nullable=False),
        sa.Column("entity_id", sa.String(64)),
        sa.Column("meta", pg.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("ts", TZ, nullable=False, server_default=NOW),
    )

    # Row-level security for per-user data. The API connects as the table owner (bypasses RLS);
    # policies apply to any non-owner role (analytics, support tooling).
    for table in ("user_preferences", "consents"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"CREATE POLICY {table}_owner ON {table} "
            "USING (user_id::text = current_setting('signbridge.user_id', true))"
        )


def downgrade() -> None:
    for table in (
        "audit_log", "media_cache", "feature_flags", "sign_scripts", "transcripts", "sessions",
        "sign_clips", "signs", "consents", "user_preferences", "sign_languages", "users",
    ):
        op.drop_table(table)
    bind = op.get_bind()
    online = not op.get_context().as_sql
    for enum in (session_mode, sign_status, consent_type, user_role):
        enum.drop(bind, checkfirst=online)
