"""JWT issuing/verification and auth dependencies."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import Settings, get_settings
from .errors import ProblemError

bearer = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class Principal:
    user_id: uuid.UUID
    role: str
    is_guest: bool


def issue_token(
    settings: Settings, user_id: uuid.UUID, role: str, *, guest: bool
) -> tuple[str, int]:
    ttl = settings.guest_ttl_seconds if guest else settings.jwt_ttl_seconds
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "role": role,
        "guest": guest,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=ttl)).timestamp()),
        "iss": "signbridge",
    }
    token = jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)
    return token, ttl


def decode_token(settings: Settings, token: str) -> Principal:
    try:
        claims = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            issuer="signbridge",
            options={"require": ["exp", "sub", "iss"]},
        )
        return Principal(
            user_id=uuid.UUID(claims["sub"]),
            role=str(claims.get("role", "user")),
            is_guest=bool(claims.get("guest", False)),
        )
    except (jwt.PyJWTError, ValueError) as exc:
        raise ProblemError(401, "Unauthorized", "Invalid or expired token.") from exc


def current_principal(
    request: Request,
    creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> Principal:
    if creds is None or creds.scheme.lower() != "bearer":
        raise ProblemError(401, "Unauthorized", "Missing bearer token.")
    principal = decode_token(settings, creds.credentials)
    request.state.principal = principal
    return principal


CurrentPrincipal = Annotated[Principal, Depends(current_principal)]
