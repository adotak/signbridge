"""Contract tests: the same fixtures are validated by JSON Schema, Pydantic, and (in TS) Ajv."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import jsonschema
import pytest
from pydantic import ValidationError

from signbridge_nlp.signscript import SignScript

ROOT = Path(__file__).resolve().parents[3]
SCHEMA_DIR = ROOT / "packages" / "sign-core" / "schema"
SCHEMA = json.loads((SCHEMA_DIR / "signscript.schema.json").read_text("utf-8"))
FIXTURES = sorted((SCHEMA_DIR / "examples").glob("*.json"))


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.name)
def test_fixture_agrees_between_jsonschema_and_pydantic(path: Path) -> None:
    doc = json.loads(path.read_text("utf-8"))
    expected_valid = path.name.startswith("valid_")
    schema_ok = jsonschema.Draft202012Validator(SCHEMA).is_valid(doc)
    try:
        SignScript.model_validate(doc)
        pyd_ok = True
    except ValidationError:
        pyd_ok = False
    assert schema_ok == expected_valid
    assert pyd_ok == expected_valid


def test_pydantic_roundtrip_is_schema_valid() -> None:
    doc = json.loads((SCHEMA_DIR / "examples" / "valid_yes_no_question.json").read_text("utf-8"))
    dumped = SignScript.model_validate(doc).model_dump(mode="json", exclude_none=True)
    jsonschema.validate(dumped, SCHEMA)
    assert dumped["segments"][0]["tokens"][4] == {
        "type": "fingerspell",
        "text": "ALI",
        "confidence": 1.0,
    }


def test_generated_models_are_up_to_date() -> None:
    script = ROOT / "services" / "nlp" / "scripts" / "gen_models.py"
    r = subprocess.run([sys.executable, str(script), "--check"], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
