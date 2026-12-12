"""Runtime settings, read from environment variables and backend/.env."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")


def _int(name: str, default: int, low: int, high: int) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except ValueError:
        return default
    return max(low, min(value, high))


class Settings:
    """Settings are properties so tests (and Vercel) can change env vars at runtime."""

    APP_NAME = "CodeMind AI"
    APP_VERSION = "2.0.0"

    @property
    def is_hosted(self) -> bool:
        """True on Vercel (or when HOSTED=1): never run code on the server itself."""
        return bool(os.getenv("VERCEL", "").strip() or os.getenv("HOSTED", "").strip() in {"1", "true"})

    @property
    def gemini_api_key(self) -> str:
        return (os.getenv("GEMINI_API_KEY", "") or os.getenv("GOOGLE_API_KEY", "")).strip()

    @property
    def gemini_model(self) -> str:
        return os.getenv("GEMINI_MODEL", "").strip() or "gemini-3.5-flash-lite"

    @property
    def ai_timeout_ms(self) -> int:
        return _int("AI_TIMEOUT_SECONDS", 40, 5, 120) * 1000

    @property
    def cors_origins(self) -> list[str]:
        raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()] or ["http://localhost:5173"]

    @property
    def cors_origin_regex(self) -> str | None:
        return os.getenv("CORS_ORIGIN_REGEX", "").strip() or None

    @property
    def local_runner_enabled(self) -> bool:
        """Run Java/C (and the Python fallback) with this machine's own compilers."""
        if self.is_hosted:
            return False
        return os.getenv("LOCAL_RUNNER", "on").strip().lower() not in {"off", "0", "false", "no"}

    @property
    def judge0_url(self) -> str:
        return os.getenv("JUDGE0_URL", "https://judge0-ce.p.rapidapi.com").strip().rstrip("/")

    @property
    def judge0_api_key(self) -> str:
        return os.getenv("JUDGE0_API_KEY", "").strip()

    @property
    def judge0_configured(self) -> bool:
        # A RapidAPI-hosted Judge0 needs a key; a self-hosted one (any other URL) may not.
        return bool(self.judge0_api_key) or "rapidapi.com" not in self.judge0_url

    @property
    def github_client_id(self) -> str:
        return os.getenv("GITHUB_CLIENT_ID", "").strip()

    @property
    def github_client_secret(self) -> str:
        return os.getenv("GITHUB_CLIENT_SECRET", "").strip()

    @property
    def github_url(self) -> str:
        """github.com, or a GitHub Enterprise address."""
        return os.getenv("GITHUB_URL", "https://github.com").rstrip("/")

    @property
    def github_api_url(self) -> str:
        return os.getenv("GITHUB_API_URL", "https://api.github.com").rstrip("/")

    @property
    def github_configured(self) -> bool:
        return bool(self.github_client_id and self.github_client_secret)

    @property
    def run_timeout_seconds(self) -> int:
        return _int("RUN_TIMEOUT_SECONDS", 6, 1, 20)

    @property
    def max_code_bytes(self) -> int:
        return _int("MAX_CODE_BYTES", 65536, 1024, 262144)

    max_output_chars = 20000
    max_tests = 6


settings = Settings()
