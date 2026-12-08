"""Phase 4: add recognition_events table for consent-gated sign recognition corrections.

Revision ID: 0003_recognition_events
Revises: 0002_reviews
Create Date: 2026-12-09
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0003_recognition_events"
down_revision = "0002_reviews"
branch_labels = None
depends_on = None

TZ = sa.DateTime(timezone=True)
NOW = sa.text("now()")


def upgrade() -> None:
    op.create_table(
        "recognition_events",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("session_id", sa.Uuid, sa.ForeignKey("sessions.id", ondelete="SET NULL")),
        sa.Column("predicted_gloss", sa.String(120), nullable=False),
        sa.Column("top_k", pg.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("sentence_text", sa.Text),
        sa.Column("confidence", sa.Float, nullable=False),
        sa.Column("user_correction", sa.Text),
        sa.Column("correction_consented", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
    )
    op.create_index("ix_rec_events_created", "recognition_events", ["created_at"])


def downgrade() -> None:
    op.drop_table("recognition_events")
