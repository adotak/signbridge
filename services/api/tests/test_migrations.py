from __future__ import annotations

import io
import re
from contextlib import redirect_stdout
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config

from signbridge_api import models  # noqa: F401
from signbridge_api.db import Base
from signbridge_api.flags import bucket, is_enabled
from signbridge_api.models import FeatureFlag

API_DIR = Path(__file__).resolve().parents[1]


def _offline_sql(monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setenv(
        "SIGNBRIDGE_DATABASE_URL", "postgresql+psycopg://u:p@localhost:5432/signbridge"
    )
    cfg = Config(str(API_DIR / "alembic.ini"))
    buf = io.StringIO()
    cfg.stdout = buf
    with redirect_stdout(buf):
        command.upgrade(cfg, "head", sql=True)
    return buf.getvalue()


def test_migration_renders_postgres_sql(monkeypatch: pytest.MonkeyPatch) -> None:
    sql = _offline_sql(monkeypatch)
    assert "CREATE EXTENSION IF NOT EXISTS vector" in sql
    assert "hnsw" in sql
    assert "VECTOR(768)" in sql.upper()
    assert "ENABLE ROW LEVEL SECURITY" in sql


def test_migration_covers_all_orm_tables(monkeypatch: pytest.MonkeyPatch) -> None:
    sql = _offline_sql(monkeypatch)
    created = set(re.findall(r"CREATE TABLE (\w+)", sql))
    created.discard("alembic_version")
    assert created == set(Base.metadata.tables)


def test_flag_rollout_is_deterministic() -> None:
    assert bucket("x", "user-1") == bucket("x", "user-1")
    f = FeatureFlag(key="x", enabled=True, rollout_percent=50, audience={})
    hits = sum(is_enabled(f, f"user-{i}") for i in range(1000))
    assert 400 < hits < 600
    f_off = FeatureFlag(key="x", enabled=False, rollout_percent=100, audience={})
    assert not is_enabled(f_off, "u")
    f_role = FeatureFlag(
        key="x", enabled=True, rollout_percent=100, audience={"roles": ["reviewer"]}
    )
    assert is_enabled(f_role, "u", "reviewer") and not is_enabled(f_role, "u", "user")
