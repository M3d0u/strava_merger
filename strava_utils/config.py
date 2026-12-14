"""Private configuration for the single-user server."""

import os
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def setting(key: str) -> str:
    if key in os.environ:
        return os.environ[key]
    for path in (ROOT / "secrets.toml", ROOT / ".streamlit/secrets.toml"):
        if path.exists():
            return str(tomllib.loads(path.read_text(encoding="utf-8")).get(key, ""))
    return ""
