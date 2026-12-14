from __future__ import annotations

import pytest
from pydantic import ValidationError

from signbridge_api.config import DEV_JWT_SECRET, Settings

POSTGRES = "postgresql+psycopg://u:p@db:5432/signbridge"
SECRET = "a-real-secret-0123456789-abcdefghijkl"


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("ENV", "JWT_SECRET", "DATABASE_URL"):
        monkeypatch.delenv(f"SIGNBRIDGE_{name}", raising=False)


def _settings(**kwargs: str) -> Settings:
    return Settings(_env_file=None, **kwargs)


def test_development_works_without_any_configuration() -> None:
    assert _settings().jwt_secret == DEV_JWT_SECRET


@pytest.mark.parametrize("env", ["staging", "production"])
def test_deployments_refuse_development_defaults(env: str) -> None:
    with pytest.raises(ValidationError, match="SIGNBRIDGE_JWT_SECRET"):
        _settings(env=env, database_url=POSTGRES)
    with pytest.raises(ValidationError, match="SIGNBRIDGE_DATABASE_URL"):
        _settings(env=env, jwt_secret=SECRET)
    assert _settings(env=env, database_url=POSTGRES, jwt_secret=SECRET).env == env


def test_misspelled_env_is_rejected() -> None:
    # Otherwise "prod" would silently run with development behaviour.
    with pytest.raises(ValidationError):
        _settings(env="prod")
