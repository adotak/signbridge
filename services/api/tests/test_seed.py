from __future__ import annotations

import json
from pathlib import Path

from signbridge_api.db import Database
from signbridge_api.models import Sign, SignStatus
from signbridge_api.seed import seed

LEX = Path(__file__).resolve().parents[3] / "data" / "lexicon_seed"


def test_seed_is_idempotent_and_all_draft() -> None:
    db = Database("sqlite+pysqlite:///:memory:")
    db.create_all()
    with db.session_factory() as s:
        first = seed(s, LEX)
        second = seed(s, LEX)
        assert first["sign_languages"] == 2
        assert first["signs"] >= 2 * (50 + 26)
        assert second == {"sign_languages": 0, "signs": 0, "feature_flags": 0}
        assert all(x.status == SignStatus.draft for x in s.query(Sign).all())


def test_seed_files_have_unique_ids_and_alphabets() -> None:
    ids: set[str] = set()
    for path in LEX.glob("signs_*.json"):
        doc = json.loads(path.read_text("utf-8"))
        cats = {s["category"] for s in doc["signs"]}
        assert "alphabet_latin" in cats
        for s in doc["signs"]:
            assert s["id"] not in ids
            ids.add(s["id"])
            assert s["status"] == "draft"
    assert any(i.startswith("psl_fs_ur_") for i in ids)
