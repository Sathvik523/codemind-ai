"""Test setup: never call the real Gemini, Judge0 or GitHub services."""

import os
import sys
from pathlib import Path

# Set before the app loads backend/.env (load_dotenv never overrides existing variables).
os.environ["GEMINI_API_KEY"] = ""
os.environ["GOOGLE_API_KEY"] = ""
os.environ["JUDGE0_API_KEY"] = ""
os.environ["GITHUB_CLIENT_ID"] = ""
os.environ["GITHUB_CLIENT_SECRET"] = ""
os.environ["LOCAL_RUNNER"] = "on"
os.environ.pop("VERCEL", None)
os.environ.pop("HOSTED", None)

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture()
def client() -> TestClient:
    return TestClient(app)
