"""Phase 0 routers: health, auth, me (preferences/consents/erasure), flags, lexicon."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError

from . import __version__
from .config import Settings, get_settings
from .deps import DbSession
from .errors import ProblemError
from .flags import is_enabled
from .models import (
    AuditLog,
    Consent,
    FeatureFlag,
    Sign,
    SignLanguage,
    SignStatus,
    User,
    UserPreferences,
)
from .schemas import (
    ConsentIn,
    ConsentOut,
    FeatureFlagOut,
    GuestRequest,
    Health,
    LoginRequest,
    Me,
    Page,
    PreferencesIn,
    PreferencesOut,
    SignLanguageOut,
    SignOut,
    SignupRequest,
    SignupResponse,
    TokenResponse,
)
from .security import CurrentPrincipal, issue_token
from .supabase_auth import request_supabase_auth

SettingsDep = Annotated[Settings, Depends(get_settings)]

health_router = APIRouter(tags=["health"])
v1 = APIRouter(prefix="/v1")


@health_router.get("/healthz", response_model=Health)
def healthz(session: DbSession, settings: SettingsDep) -> Health:
    db_ok: bool
    try:
        session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False
    return Health(
        status="ok" if db_ok else "degraded",
        version=__version__,
        database="ok" if db_ok else "error",
        env=settings.env,
    )


# --------------------------------------------------------------------------- auth


@v1.post("/auth/guest", response_model=TokenResponse, tags=["auth"])
def auth_guest(
    session: DbSession, settings: SettingsDep, body: GuestRequest | None = None
) -> TokenResponse:
    locale = body.locale if body else "en"
    user = User(display_name="Guest", auth_provider="guest", locale=locale)
    session.add(user)
    session.flush()
    session.add(UserPreferences(user_id=user.id, ui_language=locale[:2]))
    session.commit()
    token, ttl = issue_token(settings, user.id, user.role.value, guest=True)
    return TokenResponse(access_token=token, expires_in=ttl, user_id=user.id, guest=True)


def _persist_supabase_user(
    session: DbSession,
    user_id: uuid.UUID,
    email: str | None,
    display_name: str | None = None,
    locale: str = "en",
) -> User:
    user = session.get(User, user_id)
    if user is not None:
        if user.deleted_at is not None:
            raise ProblemError(403, "Account deleted", "This account has been deleted.")
        if email is not None:
            user.email = email
        if display_name:
            user.display_name = display_name
    else:
        if email is not None and session.scalar(select(User.id).where(User.email == email)):
            raise ProblemError(409, "Account conflict", "This email belongs to another account.")
        user = User(
            id=user_id,
            email=email,
            display_name=display_name or (email.split("@", 1)[0] if email else "User"),
            auth_provider="supabase",
            locale=locale,
        )
        session.add(user)
        session.add(UserPreferences(user_id=user_id, ui_language=locale[:2]))
    try:
        session.commit()
    except IntegrityError as exc:
        session.rollback()
        raise ProblemError(
            409, "Account conflict", "Could not create the account profile."
        ) from exc
    return user


@v1.post("/auth/signup", response_model=SignupResponse, status_code=201, tags=["auth"])
def auth_signup(body: SignupRequest, session: DbSession, settings: SettingsDep) -> SignupResponse:
    result = request_supabase_auth(
        settings,
        "signup",
        {
            "email": body.email,
            "password": body.password.get_secret_value(),
            "data": {"display_name": body.display_name, "locale": body.locale},
        },
    )
    auth_user = result.get("user") or result
    if not isinstance(auth_user, dict):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid user."
        )
    try:
        user_id = uuid.UUID(str(auth_user["id"]))
    except (KeyError, ValueError, TypeError) as exc:
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid user."
        ) from exc
    email = auth_user.get("email")
    if email is not None and not isinstance(email, str):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid user."
        )
    email = email or body.email
    token = result.get("access_token")
    expires_in = result.get("expires_in")
    if token is not None and (
        not isinstance(token, str)
        or not token
        or not isinstance(expires_in, int)
        or expires_in <= 0
    ):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid session."
        )
    if token:
        _persist_supabase_user(session, user_id, email, body.display_name, body.locale)
    return SignupResponse(
        user_id=user_id,
        email=email,
        confirmation_required=not bool(token),
        access_token=token,
        expires_in=expires_in if token else None,
    )


@v1.post("/auth/login", response_model=TokenResponse, tags=["auth"])
def auth_login(
    body: LoginRequest, session: DbSession, settings: SettingsDep
) -> TokenResponse:
    result = request_supabase_auth(
        settings,
        "token?grant_type=password",
        {"email": body.email, "password": body.password.get_secret_value()},
    )
    auth_user = result.get("user")
    if not isinstance(auth_user, dict):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid session."
        )
    try:
        user_id = uuid.UUID(str(auth_user["id"]))
    except (KeyError, ValueError, TypeError) as exc:
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid session."
        ) from exc
    access_token = result.get("access_token")
    expires_in = result.get("expires_in")
    if (
        not isinstance(access_token, str)
        or not access_token
        or not isinstance(expires_in, int)
        or expires_in <= 0
    ):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid session."
        )
    metadata = auth_user.get("user_metadata")
    display_name = metadata.get("display_name") if isinstance(metadata, dict) else None
    locale = metadata.get("locale") if isinstance(metadata, dict) else None
    email = auth_user.get("email")
    if email is not None and not isinstance(email, str):
        raise ProblemError(
            502, "Authentication provider error", "Supabase Auth returned an invalid user."
        )
    _persist_supabase_user(
        session,
        user_id,
        email or body.email,
        display_name if isinstance(display_name, str) else None,
        locale if isinstance(locale, str) and locale in {"en", "ur", "ps"} else "en",
    )
    return TokenResponse(
        access_token=access_token,
        expires_in=expires_in,
        user_id=user_id,
        guest=False,
    )


def _active_user(session: DbSession, principal: CurrentPrincipal) -> User:
    user = session.get(User, principal.user_id)
    if user is None or user.deleted_at is not None:
        raise ProblemError(401, "Unauthorized", "User no longer exists.")
    return user


@v1.get("/me", response_model=Me, tags=["me"])
def me(session: DbSession, principal: CurrentPrincipal) -> Me:
    user = _active_user(session, principal)
    return Me(
        user_id=user.id,
        role=user.role.value,
        guest=principal.is_guest,
        display_name=user.display_name,
        locale=user.locale,
    )


def _prefs_out(session: DbSession, p: UserPreferences) -> PreferencesOut:
    code = None
    if p.sign_language_id is not None:
        lang = session.get(SignLanguage, p.sign_language_id)
        code = lang.code if lang else None
    return PreferencesOut(
        sign_language=code,
        caption_font_size=p.caption_font_size,
        caption_contrast_mode=p.caption_contrast_mode,
        avatar_speed=p.avatar_speed,
        avatar_position=p.avatar_position,
        haptics_enabled=p.haptics_enabled,
        private_mode=p.private_mode,
        tts_voice_id=p.tts_voice_id,
        ui_language=p.ui_language,
        name_alert_text=p.name_alert_text,
        updated_at=p.updated_at,
    )


def _get_prefs(session: DbSession, user: User) -> UserPreferences:
    prefs = session.get(UserPreferences, user.id)
    if prefs is None:
        prefs = UserPreferences(user_id=user.id)
        session.add(prefs)
        session.flush()
    return prefs


@v1.get("/me/preferences", response_model=PreferencesOut, tags=["me"])
def get_preferences(session: DbSession, principal: CurrentPrincipal) -> PreferencesOut:
    user = _active_user(session, principal)
    prefs = _get_prefs(session, user)
    session.commit()
    return _prefs_out(session, prefs)


@v1.put("/me/preferences", response_model=PreferencesOut, tags=["me"])
def put_preferences(
    body: PreferencesIn, session: DbSession, principal: CurrentPrincipal
) -> PreferencesOut:
    user = _active_user(session, principal)
    prefs = _get_prefs(session, user)
    data = body.model_dump(exclude_unset=True)
    if "sign_language" in data:
        code = data.pop("sign_language")
        if code is None:
            prefs.sign_language_id = None
        else:
            lang = session.scalar(select(SignLanguage).where(SignLanguage.code == code))
            if lang is None:
                raise ProblemError(422, "Unknown sign language", f"'{code}' is not supported.")
            prefs.sign_language_id = lang.id
    for k, v in data.items():
        setattr(prefs, k, v)
    prefs.updated_at = datetime.now(UTC)
    session.commit()
    return _prefs_out(session, prefs)


@v1.get("/me/consents", response_model=list[ConsentOut], tags=["me", "privacy"])
def list_consents(session: DbSession, principal: CurrentPrincipal) -> list[ConsentOut]:
    _active_user(session, principal)
    rows = session.scalars(
        select(Consent).where(Consent.user_id == principal.user_id).order_by(Consent.granted_at)
    ).all()
    return [ConsentOut.model_validate(r) for r in rows]


@v1.post("/me/consents", response_model=ConsentOut, status_code=201, tags=["me", "privacy"])
def record_consent(body: ConsentIn, session: DbSession, principal: CurrentPrincipal) -> ConsentOut:
    """Consents are append-only and logged; revoking closes the previous grant."""
    _active_user(session, principal)
    now = datetime.now(UTC)
    open_grants = session.scalars(
        select(Consent).where(
            Consent.user_id == principal.user_id,
            Consent.type == body.type,
            Consent.granted.is_(True),
            Consent.revoked_at.is_(None),
        )
    ).all()
    for g in open_grants:
        g.revoked_at = now
    row = Consent(
        user_id=principal.user_id, type=body.type, granted=body.granted, version=body.version
    )
    session.add(row)
    session.add(
        AuditLog(
            actor_id=str(principal.user_id),
            action="consent.granted" if body.granted else "consent.revoked",
            entity="consent",
            entity_id=body.type.value,
        )
    )
    session.commit()
    return ConsentOut.model_validate(row)


@v1.delete("/me", status_code=204, tags=["me", "privacy"])
def delete_me(session: DbSession, principal: CurrentPrincipal) -> Response:
    """Right to erasure: soft-delete now; preferences/consents removed immediately.
    A scheduled hard-delete job (Phase 6) purges remaining rows within N days."""
    user = _active_user(session, principal)
    user.deleted_at = datetime.now(UTC)
    user.email = None
    user.display_name = "deleted"
    prefs = session.get(UserPreferences, user.id)
    if prefs:
        session.delete(prefs)
    for c in session.scalars(select(Consent).where(Consent.user_id == user.id)).all():
        session.delete(c)
    session.add(AuditLog(actor_id=None, action="user.erased", entity="user"))
    session.commit()
    return Response(status_code=204)


# --------------------------------------------------------------------------- flags


@v1.get("/feature-flags", response_model=list[FeatureFlagOut], tags=["flags"])
def feature_flags(session: DbSession, principal: CurrentPrincipal) -> list[FeatureFlagOut]:
    rows = session.scalars(select(FeatureFlag).order_by(FeatureFlag.key)).all()
    return [
        FeatureFlagOut(key=f.key, enabled=is_enabled(f, str(principal.user_id), principal.role))
        for f in rows
    ]


# --------------------------------------------------------------------------- lexicon


@v1.get("/sign-languages", response_model=list[SignLanguageOut], tags=["lexicon"])
def sign_languages(session: DbSession, response: Response) -> list[SignLanguageOut]:
    response.headers["Cache-Control"] = "public, max-age=300"
    rows = session.scalars(select(SignLanguage).order_by(SignLanguage.code)).all()
    return [SignLanguageOut.model_validate(r) for r in rows]


@v1.get("/signs", response_model=Page[SignOut], tags=["lexicon"])
def list_signs(
    session: DbSession,
    settings: SettingsDep,
    lang: Annotated[str | None, Query(pattern=r"^[A-Z]{2,5}$")] = None,
    query: Annotated[str | None, Query(max_length=80)] = None,
    status: SignStatus | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[SignOut]:
    stmt = select(Sign, SignLanguage.code).join(SignLanguage)
    if lang:
        stmt = stmt.where(SignLanguage.code == lang)
    if query:
        like = f"%{query.lower()}%"
        stmt = stmt.where(func.lower(Sign.gloss).like(like) | func.lower(Sign.lemma).like(like))
    if status:
        stmt = stmt.where(Sign.status == status)
    elif settings.is_production:
        # Unvalidated (draft) signs are hidden in production (Section 21).
        stmt = stmt.where(Sign.status == SignStatus.validated)
    total = session.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = session.execute(stmt.order_by(Sign.id).limit(limit).offset(offset)).all()
    items = [
        SignOut(
            id=s.id,
            sign_language=code,
            gloss=s.gloss,
            lemma=s.lemma,
            pos=s.pos,
            definition=s.definition,
            category=s.category,
            status=s.status.value,
        )
        for s, code in rows
    ]
    return Page[SignOut](items=items, total=total, limit=limit, offset=offset)
