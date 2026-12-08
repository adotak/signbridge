"""Idempotent seed loader: sign languages, starter lexicon (draft), feature flags.

Seed files live in `data/lexicon_seed/`. Every sign is seeded with status `draft` unless the
seed file explicitly marks it `validated` by a named Deaf reviewer (none do yet).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import FeatureFlag, Sign, SignLanguage, SignStatus

DEFAULT_FEATURE_FLAGS: dict[str, bool] = {
    # Section 4.2 differentiators; all off until built and validated.
    "multi_language_input": False,
    "pashto_urdu_stt": False,
    "non_manual_signals": True,
    "emotion_layer": False,
    "diarization_avatars": False,
    "sound_events": False,
    "name_called_alert": False,
    "domain_glossaries": False,
    "offline_mode": False,
    "summarizer": False,
    "sign_video_export": False,
    "counter_mode": False,
    "quick_phrases": False,
    "learning_mode": False,
    "community_lexicon": False,
    "haptics": False,
    "learned_text_to_gloss": False,
    "aac_fallback": False,
    "developer_sdk": False,
    "csl_recognition_experimental": False,
}


def load_json(path: Path) -> Any:
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def seed(session: Session, lexicon_dir: Path) -> dict[str, int]:
    counts = {"sign_languages": 0, "signs": 0, "feature_flags": 0}

    languages = load_json(lexicon_dir / "sign_languages.json")
    code_to_id: dict[str, int] = {}
    for lang in languages:
        row = session.scalar(select(SignLanguage).where(SignLanguage.code == lang["code"]))
        if row is None:
            row = SignLanguage(
                code=lang["code"],
                name=lang["name"],
                region=lang["region"],
                fingerspelling_set=lang["fingerspelling_set"],
                status=lang.get("status", "active"),
            )
            session.add(row)
            session.flush()
            counts["sign_languages"] += 1
        code_to_id[row.code] = row.id

    for path in sorted(lexicon_dir.glob("signs_*.json")):
        doc = load_json(path)
        lang_id = code_to_id[doc["sign_language"]]
        for s in doc["signs"]:
            if session.get(Sign, s["id"]) is not None:
                continue
            status = SignStatus(s.get("status", "draft"))
            if status == SignStatus.validated and not s.get("validated_by"):
                status = SignStatus.draft  # never claim validation without a reviewer
            session.add(
                Sign(
                    id=s["id"],
                    sign_language_id=lang_id,
                    gloss=s["gloss"],
                    lemma=s["lemma"],
                    pos=s.get("pos"),
                    definition=s.get("definition"),
                    category=s.get("category"),
                    two_handed=s.get("two_handed"),
                    dialect_tag=s.get("dialect_tag"),
                    status=status,
                )
            )
            counts["signs"] += 1

    for key, enabled in DEFAULT_FEATURE_FLAGS.items():
        if session.get(FeatureFlag, key) is None:
            session.add(
                FeatureFlag(key=key, enabled=enabled, rollout_percent=100 if enabled else 0)
            )
            counts["feature_flags"] += 1

    session.commit()
    return counts


def main() -> None:
    from .config import get_settings
    from .db import Database

    settings = get_settings()
    db = Database(settings.database_url)
    if settings.database_url.startswith("sqlite"):
        db.create_all()
    with db.session_factory() as s:
        print(json.dumps(seed(s, settings.lexicon_dir)))


if __name__ == "__main__":
    main()
