"""JWT issuing/verification and auth dependencies."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient, PyJWKClientError

from .config import Settings, get_settings
from .errors import ProblemError

bearer = HTTPBearer(auto_error=False)


@lru_cache(maxsize=16)
def _jwks_client(url: str) -> PyJWKClient:
    return PyJWKClient(url)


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
        header = jwt.get_unverified_header(token)
        unverified = jwt.decode(token, options={"verify_signature": False})
        if unverified.get("iss") == "signbridge":
            claims = jwt.decode(
                token,
                settings.jwt_secret,
                algorithms=[settings.jwt_algorithm],
                issuer="signbridge",
                options={"require": ["exp", "sub", "iss"]},
            )
        else:
            if not settings.supabase_url:
                raise jwt.InvalidTokenError("Supabase is not configured.")
            issuer = f"{settings.supabase_url.rstrip('/')}/auth/v1"
            algorithm = header.get("alg")
            if algorithm == "HS256" and settings.supabase_jwt_secret:
                key = settings.supabase_jwt_secret
            elif algorithm in {"ES256", "RS256", "EdDSA"}:
                key = _jwks_client(f"{issuer}/.well-known/jwks.json").get_signing_key_from_jwt(
                    token
                ).key
            else:
                raise jwt.InvalidTokenError("Unsupported Supabase signing algorithm.")
            claims = jwt.decode(
                token,
                key,
                algorithms=[algorithm],
                issuer=issuer,
                audience="authenticated",
                options={"require": ["exp", "sub", "iss", "aud"]},
            )
        app_metadata = claims.get("app_metadata")
        app_role = app_metadata.get("signbridge_role") if isinstance(app_metadata, dict) else None
        role = app_role if app_role in {"user", "reviewer", "admin", "developer"} else "user"
        return Principal(
            user_id=uuid.UUID(claims["sub"]),
            role=role,
            is_guest=bool(claims.get("guest", False)),
        )
    except (jwt.PyJWTError, PyJWKClientError, ValueError) as exc:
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
