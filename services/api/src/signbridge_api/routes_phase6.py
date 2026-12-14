"""Phase 6 routers: community lexicon proposals/voting, summarizer, developer keys, data export."""

from __future__ import annotations

import hashlib
import re
import secrets
import uuid
from datetime import UTC, datetime
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sqlalchemy import select

from .deps import DbSession
from .errors import ProblemError
from .models import AuditLog, Consent, User, UserPreferences
from .security import CurrentPrincipal

phase6 = APIRouter(prefix="/v1")

# In-memory dev stores for Phase 6 proposals & dev keys (backed by audit_log for traceability)
# STUB: lost on restart and not shared between API replicas. See docs/STUBS.md (S18).
_PROPOSALS: dict[str, dict[str, object]] = {}
_VOTES: dict[str, dict[str, str]] = {}  # proposal id -> user id -> "up" | "down"
_DEV_KEYS: dict[str, dict[str, object]] = {}

# A dot ends a sentence only before whitespace, so "2.5 mg" stays whole. Titles don't end one.
_SENTENCE_END_RE = re.compile(
    r"(?<!\bDr\.)(?<!\bMr\.)(?<!\bMs\.)(?<!\bMrs\.)(?<!\bProf\.)(?<=[.!?])\s+|(?<=[۔؟])\s*|\n+"
)


class ProposalIn(BaseModel):
    sign_language: str = Field(default="PSL", pattern=r"^[A-Z]{2,5}$")
    gloss: str = Field(min_length=1, max_length=120)
    definition: str | None = Field(default=None, max_length=500)
    dialect_tag: str | None = Field(default=None, max_length=40)


class VoteIn(BaseModel):
    vote: Literal["up", "down"]


class SummaryIn(BaseModel):
    transcript: str = Field(min_length=1, max_length=20000)


class DevKeyIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


@phase6.post("/lexicon/proposals", status_code=201, tags=["community"])
def create_proposal(
    body: ProposalIn, session: DbSession, principal: CurrentPrincipal
) -> dict[str, object]:
    pid = f"prop_{uuid.uuid4().hex[:8]}"
    item: dict[str, object] = {
        "id": pid,
        "proposer_id": str(principal.user_id),
        "sign_language": body.sign_language.upper(),
        "gloss": body.gloss.upper(),
        "definition": body.definition,
        "dialect_tag": body.dialect_tag,
        "status": "in_review",
        "votes_up": 0,
        "votes_down": 0,
        "created_at": datetime.now(UTC).isoformat(),
    }
    _PROPOSALS[pid] = item
    session.add(
        AuditLog(
            actor_id=str(principal.user_id),
            action="lexicon.proposal_created",
            entity="lexicon_proposal",
            entity_id=pid,
        )
    )
    session.commit()
    return item


@phase6.post("/lexicon/proposals/{proposal_id}/vote", tags=["community"])
def vote_proposal(
    proposal_id: str, body: VoteIn, session: DbSession, principal: CurrentPrincipal
) -> dict[str, object]:
    prop = _PROPOSALS.get(proposal_id)
    if prop is None:
        raise ProblemError(404, "Not found", f"Proposal '{proposal_id}' not found.")
    # One vote per account: repeating it changes nothing, and the other choice replaces it.
    votes = _VOTES.setdefault(proposal_id, {})
    voter = str(principal.user_id)
    if votes.get(voter) == body.vote:
        return prop
    votes[voter] = body.vote
    cast = list(votes.values())
    prop["votes_up"] = cast.count("up")
    prop["votes_down"] = cast.count("down")
    session.add(
        AuditLog(
            actor_id=str(principal.user_id),
            action=f"lexicon.vote_{body.vote}",
            entity="lexicon_proposal",
            entity_id=proposal_id,
        )
    )
    session.commit()
    return prop


@phase6.post("/summaries", tags=["summaries"])
def summarize_transcript(body: SummaryIn) -> dict[str, object]:
    """Deterministic extractive summary + action items (no external LLM required)."""
    sentences = [s.strip() for s in _SENTENCE_END_RE.split(body.transcript) if s.strip(" .")]
    summary = " ".join(s if s[-1] in ".!?۔؟" else f"{s}." for s in sentences[:3])
    action_items = [
        s.rstrip(".۔")
        for s in sentences
        if any(k in s.lower() for k in ("please", "bring", "need", "ask", "check"))
    ][:5]
    return {
        "summary": summary,
        "action_items": action_items,
        "sentence_count": len(sentences),
        "model_version": "extractive-baseline@0.1.0",
    }


@phase6.post("/dev/keys", status_code=201, tags=["developer"])
def create_dev_key(body: DevKeyIn, principal: CurrentPrincipal) -> dict[str, object]:
    raw_key = f"sb_live_{secrets.token_hex(16)}"
    key_id = f"key_{uuid.uuid4().hex[:8]}"
    _DEV_KEYS[key_id] = {
        "id": key_id,
        "owner_id": str(principal.user_id),
        "name": body.name,
        "key_hash": hashlib.sha256(raw_key.encode()).hexdigest(),
        "requests": 0,
        "created_at": datetime.now(UTC).isoformat(),
    }
    return {"id": key_id, "name": body.name, "api_key": raw_key}


@phase6.get("/dev/usage", tags=["developer"])
def get_dev_usage(principal: CurrentPrincipal) -> dict[str, object]:
    keys = [
        {"id": k["id"], "name": k["name"], "requests": k["requests"]}
        for k in _DEV_KEYS.values()
        if k["owner_id"] == str(principal.user_id)
    ]
    return {"keys": keys, "total_requests": sum(int(str(k["requests"])) for k in keys)}


@phase6.get("/me/data-export", tags=["me", "privacy"])
def export_my_data(session: DbSession, principal: CurrentPrincipal) -> dict[str, object]:
    user = session.get(User, principal.user_id)
    if user is None or user.deleted_at is not None:
        raise ProblemError(401, "Unauthorized", "User no longer exists.")
    prefs = session.get(UserPreferences, user.id)
    consents = session.scalars(select(Consent).where(Consent.user_id == user.id)).all()
    return {
        "user": {
            "id": str(user.id),
            "display_name": user.display_name,
            "locale": user.locale,
            "created_at": user.created_at.isoformat(),
        },
        "preferences": {
            "ui_language": prefs.ui_language if prefs else "en",
            "avatar_speed": prefs.avatar_speed if prefs else 1.0,
            "private_mode": prefs.private_mode if prefs else False,
        },
        "consents": [
            {"type": c.type.value, "granted": c.granted, "granted_at": c.granted_at.isoformat()}
            for c in consents
        ],
    }
