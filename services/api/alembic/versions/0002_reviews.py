"""Phase 1: add reviews table for Deaf-reviewer feedback (Section 8.6 / 9).

Revision ID: 0002_reviews
Revises: 0001_initial
Create Date: 2026-12-09
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0002_reviews"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

review_target_type = pg.ENUM(
    "sign", "clip", "translation", "recognition",
    name="review_target_type", create_type=False,
)
TZ = sa.DateTime(timezone=True)
NOW = sa.text("now()")


def upgrade() -> None:
    bind = op.get_bind()
    online = not op.get_context().as_sql
    review_target_type.create(bind, checkfirst=online)

    op.create_table(
        "reviews",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("reviewer_id", sa.Uuid, sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("target_type", review_target_type, nullable=False),
        sa.Column("target_id", sa.String(120), nullable=False),
        sa.Column("rating_understandable", sa.Integer, nullable=False),
        sa.Column("rating_natural", sa.Integer, nullable=False),
        sa.Column("error_tag", sa.String(40)),
        sa.Column("comment", sa.Text),
        sa.Column("created_at", TZ, nullable=False, server_default=NOW),
        sa.CheckConstraint("rating_understandable BETWEEN 1 AND 5", name="ck_review_understandable"),
        sa.CheckConstraint("rating_natural BETWEEN 1 AND 5", name="ck_review_natural"),
    )
    op.create_index("ix_reviews_target", "reviews", ["target_type", "target_id"])


def downgrade() -> None:
    op.drop_table("reviews")
    bind = op.get_bind()
    online = not op.get_context().as_sql
    review_target_type.drop(bind, checkfirst=online)
