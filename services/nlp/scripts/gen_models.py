"""Regenerate Pydantic SignScript models from the JSON Schema (single source of truth).

Usage:  python services/nlp/scripts/gen_models.py [--check]
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SCHEMA = ROOT / "packages" / "sign-core" / "schema" / "signscript.schema.json"
OUT = ROOT / "services" / "nlp" / "src" / "signbridge_nlp" / "generated" / "signscript.py"

ARGS = [
    "--input-file-type", "jsonschema",
    "--output-model-type", "pydantic_v2.BaseModel",
    "--target-python-version", "3.11",
    "--use-annotated",
    "--use-standard-collections",
    "--use-union-operator",
    "--field-constraints",
    "--disable-timestamp",
    "--use-title-as-name",
    "--enum-field-as-literal", "all",
]


def generate(dest: Path) -> None:
    subprocess.run(  # noqa: S603
        [sys.executable, "-m", "datamodel_code_generator", "--input", str(SCHEMA),
         "--output", str(dest), *ARGS],
        check=True,
    )


def main() -> int:
    if "--check" in sys.argv:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_out = Path(tmp) / "signscript.py"
            generate(tmp_out)
            norm = lambda p: p.read_text("utf-8").replace("\r\n", "\n")  # noqa: E731
            if norm(tmp_out) != norm(OUT):
                print("Generated Pydantic models are stale. Run gen_models.py", file=sys.stderr)
                return 1
        print("Pydantic models up to date.")
        return 0
    generate(OUT)
    print(f"wrote {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
