"""Runtime configuration (12-factor; all settings via SIGNBRIDGE_* env vars)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal, Self

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[4]
DEV_JWT_SECRET = "dev-only-insecure-secret-change-me-0000"  # noqa: S105  (public: it is in the repo)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="SIGNBRIDGE_", env_file=".env", extra="ignore")

    env: Literal["development", "test", "staging", "production"] = "development"
    database_url: str = "sqlite+pysqlite:///./signbridge-dev.db"
    redis_url: str = "redis://localhost:6379/0"
    jwt_secret: str = Field(default=DEV_JWT_SECRET, min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_ttl_seconds: int = 3600
    guest_ttl_seconds: int = 900
    supabase_url: str | None = None
    supabase_anon_key: str | None = None
    supabase_jwt_secret: str | None = None
    cors_origins: str = "http://localhost:3000"
    rules_dir: Path = REPO_ROOT / "data" / "rules"
    lexicon_dir: Path = REPO_ROOT / "data" / "lexicon_seed"
    signs_dir: Path = REPO_ROOT / "data" / "signs"
    seed_on_startup: bool = True
    livekit_url: str | None = None
    livekit_api_key: str | None = None
    livekit_api_secret: str | None = None

    @model_validator(mode="after")
    def _refuse_unsafe_deployment(self) -> Self:
        """Stop at startup rather than run a real deployment on development defaults."""
        if self.env in ("development", "test"):
            return self
        problems = []
        if self.jwt_secret == DEV_JWT_SECRET:
            problems.append(
                "SIGNBRIDGE_JWT_SECRET is the public development value; anyone could forge logins"
            )
        if self.database_url.startswith("sqlite"):
            problems.append("SIGNBRIDGE_DATABASE_URL must point to Postgres, not SQLite")
        if problems:
            raise ValueError(f"Unsafe settings for env={self.env}: " + "; ".join(problems))
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
