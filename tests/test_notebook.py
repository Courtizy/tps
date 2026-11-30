"""The deep-dive notebook is generated from scripts/make_notebook.py and carries the government-computer warning."""
import ast
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import make_notebook  # noqa: E402


def test_notebook_matches_its_generator_and_parses():
    saved = json.loads((ROOT / "notebooks" / "deep_dive.ipynb").read_text(encoding="utf-8"))
    assert saved == make_notebook.notebook(), "run python scripts/make_notebook.py"
    for code in make_notebook.code_cells():
        ast.parse(code)
    first = "".join(saved["cells"][0]["source"])
    assert "Python is usually not allowed on government computers" in first
