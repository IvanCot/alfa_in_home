"""Configuration loader with zero-dependency .env support."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]


def _load_dotenv_file(env_path: Path) -> None:
    """Populate os.environ from a local .env file without overriding existing variables."""
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


@dataclass(frozen=True)
class Settings:
    """Runtime settings for deterministic core and optional OpenRouter LLM."""

    openrouter_api_key: str
    openrouter_model: str
    openrouter_base_url: str
    llm_timeout_sec: float

    @property
    def is_llm_configured(self) -> bool:
        return bool(self.openrouter_api_key.strip())


def get_settings() -> Settings:
    """Read settings fresh from environment / local .env."""
    _load_dotenv_file(ROOT_DIR / ".env")
    raw_timeout = os.environ.get("LLM_TIMEOUT_SEC", "20").strip()
    try:
        timeout = float(raw_timeout)
    except ValueError:
        timeout = 20.0
    return Settings(
        openrouter_api_key=os.environ.get("OPENROUTER_API_KEY", "").strip(),
        openrouter_model=os.environ.get("OPENROUTER_MODEL", "openai/gpt-4o-mini").strip()
        or "openai/gpt-4o-mini",
        openrouter_base_url=os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1").strip().rstrip("/")
        or "https://openrouter.ai/api/v1",
        llm_timeout_sec=max(timeout, 1.0),
    )
