"""Supabase Auth HTTP integration."""

from __future__ import annotations

from typing import Any

import httpx

from .config import Settings
from .errors import ProblemError


def request_supabase_auth(
    settings: Settings, endpoint: str, payload: dict[str, Any]
) -> dict[str, Any]:
    supabase_url = settings.supabase_url
    anon_key = settings.supabase_anon_key
    if not supabase_url or not anon_key:
        raise ProblemError(
            503, "Authentication unavailable", "Supabase Auth is not configured."
        )

    try:
        response = httpx.post(
            f"{supabase_url.rstrip('/')}/auth/v1/{endpoint}",
            headers={"apikey": anon_key},
            json=payload,
            timeout=10.0,
        )
    except httpx.RequestError as exc:
        raise ProblemError(
            502, "Authentication provider unavailable", "Could not reach Supabase Auth."
        ) from exc

    if response.is_error:
        try:
            body = response.json()
        except ValueError:
            body = {}
        if not isinstance(body, dict):
            body = {}
        detail = body.get("msg") or body.get("message")
        if response.status_code in {400, 401} and endpoint.startswith("token?"):
            raise ProblemError(401, "Unauthorized", "Email or password is incorrect.")
        if response.status_code == 409:
            raise ProblemError(409, "Account already exists", str(detail or "Try signing in."))
        if response.status_code == 429:
            raise ProblemError(429, "Too many requests", "Try again later.")
        if response.status_code >= 500:
            raise ProblemError(
                502, "Authentication provider unavailable", "Supabase Auth returned an error."
            )
        raise ProblemError(422, "Authentication failed", str(detail or "Check your details."))

    try:
        body = response.json()
    except ValueError as exc:
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid response."
        ) from exc
    if not isinstance(body, dict):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid response."
        )
    return body
