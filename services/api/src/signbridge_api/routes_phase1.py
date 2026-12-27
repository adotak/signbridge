"""Phase 1 routers: text->sign translation, media processing, and Deaf-reviewer feedback."""

from __future__ import annotations

import hashlib
import uuid
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select

from signbridge_nlp.captions import parse_captions
from signbridge_nlp.gloss import RuleBasedTranslator, load_translator
from signbridge_nlp.signscript import SignScript

from .config import Settings, get_settings
from .deps import DbSession
from .errors import ProblemError
from .models import AuditLog, MediaCache, Review, ReviewTargetType
from .schemas import (
    CaptionCueOut,
    MediaJobOut,
    MediaProcessIn,
    ReviewIn,
    ReviewOut,
    TranslateRequest,
)
from .security import CurrentPrincipal

SettingsDep = Annotated[Settings, Depends(get_settings)]

phase1 = APIRouter(prefix="/v1")

# In-memory job store for Phase 1 dev; backed by MediaCache fingerprint in Postgres.
_MEDIA_JOBS: dict[str, MediaJobOut] = {}
MAX_MEDIA_JOBS = 500


@lru_cache(maxsize=16)
def _translator(sign_language: str, rules_dir: str, lexicon_dir: str) -> RuleBasedTranslator:
    return load_translator(sign_language, Path(rules_dir), Path(lexicon_dir))


def _get_translator(sign_language: str, settings: Settings) -> RuleBasedTranslator:
    try:
        return _translator(
            sign_language.upper(), str(settings.rules_dir), str(settings.lexicon_dir)
        )
    except FileNotFoundError as exc:
        raise ProblemError(
            422, "Unsupported sign language", f"No rules/lexicon found for '{sign_language}'."
        ) from exc


@phase1.post("/translate/text-to-sign", response_model=SignScript, tags=["translate"])
def translate_text_to_sign(body: TranslateRequest, settings: SettingsDep) -> SignScript:
    tr = _get_translator(body.sign_language, settings)
    return tr.translate(
        body.text,
        source_lang=body.source_lang,
        t_start=body.t_start,
        t_end=body.t_end,
        speaker_id=body.speaker_id,
    )


@phase1.post("/media/process", response_model=MediaJobOut, status_code=201, tags=["media"])
def process_media(
    body: MediaProcessIn, session: DbSession, settings: SettingsDep
) -> MediaJobOut:
    tr = _get_translator(body.sign_language, settings)
    raw_key = f"{body.sign_language}|{body.source_url or ''}|{body.captions_text or ''}"
    fingerprint = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()[:32]
    url_hash = (
        hashlib.sha256(body.source_url.encode("utf-8")).hexdigest()[:32]
        if body.source_url
        else None
    )

    cues_parsed = parse_captions(body.captions_text) if body.captions_text else []
    cues_out = [
        CaptionCueOut(t_start=c.t_start, t_end=c.t_end, text=c.text, speaker=c.speaker)
        for c in cues_parsed
    ]
    scripts = [
        tr.translate(
            c.text,
            source_lang=body.source_lang,
            t_start=c.t_start,
            t_end=c.t_end,
            speaker_id=c.speaker,
        ).model_dump(mode="json", exclude_none=True)
        for c in cues_parsed
    ]

    duration_ms = int(cues_out[-1].t_end * 1000) if cues_out else None
    existing = session.scalar(select(MediaCache).where(MediaCache.fingerprint == fingerprint))
    if existing is None:
        session.add(
            MediaCache(
                fingerprint=fingerprint,
                source_url_hash=url_hash,
                duration_ms=duration_ms,
                caption_track_ref="inline:vtt" if cues_out else None,
                sign_timeline_ref=f"job:{fingerprint}",
            )
        )
        session.commit()

    job_id = uuid.uuid4().hex
    notice = (
        None
        if cues_out
        else (
            "No caption track was provided and server-side STT is in stub mode. "
            "Upload a .vtt or .srt caption file alongside the video."
        )
    )
    job = MediaJobOut(
        job_id=job_id,
        status="ready" if cues_out else "needs_captions",
        fingerprint=fingerprint,
        sign_language=body.sign_language.upper(),
        cues=cues_out,
        sign_scripts=scripts,
        notice=notice,
    )
    _MEDIA_JOBS[job_id] = job
    while len(_MEDIA_JOBS) > MAX_MEDIA_JOBS:
        _MEDIA_JOBS.pop(next(iter(_MEDIA_JOBS)), None)  # oldest first
    return job


@phase1.get("/media/{job_id}", response_model=MediaJobOut, tags=["media"])
def get_media_job(job_id: str) -> MediaJobOut:
    job = _MEDIA_JOBS.get(job_id)
    if job is None:
        raise ProblemError(404, "Not found", f"Media job '{job_id}' not found.")
    return job


@phase1.post("/reviews", response_model=ReviewOut, status_code=201, tags=["reviews"])
def create_review(
    body: ReviewIn, session: DbSession, principal: CurrentPrincipal
) -> ReviewOut:
    """Deaf-reviewer & user feedback on signs, clips, translations or recognitions (Section 8.6)."""
    row = Review(
        reviewer_id=principal.user_id,
        target_type=body.target_type,
        target_id=body.target_id,
        rating_understandable=body.rating_understandable,
        rating_natural=body.rating_natural,
        error_tag=body.error_tag,
        comment=body.comment,
    )
    session.add(row)
    session.add(
        AuditLog(
            actor_id=str(principal.user_id),
            action="review.created",
            entity=body.target_type.value,
            entity_id=body.target_id,
            meta={"error_tag": body.error_tag},
        )
    )
    session.commit()
    return ReviewOut.model_validate(row)


@phase1.get("/reviews", response_model=list[ReviewOut], tags=["reviews"])
def list_reviews(
    session: DbSession,
    target_type: ReviewTargetType | None = None,
    target_id: str | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[ReviewOut]:
    stmt = select(Review).order_by(Review.created_at.desc()).limit(limit)
    if target_type:
        stmt = stmt.where(Review.target_type == target_type)
    if target_id:
        stmt = stmt.where(Review.target_id == target_id)
    rows = session.scalars(stmt).all()
    return [ReviewOut.model_validate(r) for r in rows]
