"""Feature flag evaluation (deterministic percentage rollout + audience roles)."""

from __future__ import annotations

import hashlib

from .models import FeatureFlag


def bucket(key: str, subject: str) -> int:
    """Stable 0..99 bucket for (flag, subject)."""
    digest = hashlib.sha256(f"{key}:{subject}".encode()).digest()
    return int.from_bytes(digest[:4], "big") % 100


def is_enabled(flag: FeatureFlag, subject: str | None, role: str | None = None) -> bool:
    if not flag.enabled:
        return False
    roles = (flag.audience or {}).get("roles")
    if roles and role not in roles:
        return False
    if flag.rollout_percent >= 100:
        return True
    if subject is None:
        return False
    return bucket(flag.key, subject) < flag.rollout_percent
