"""CodeMind AI setup check (Windows, macOS, Linux).

Run from the project folder:  python check_setup.py
Prints what is ready and what is missing. Never prints secret values.
Exit code 1 only for problems that stop the app from starting.
"""
from __future__ import annotations

import importlib.util
import os
import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
IS_WINDOWS = os.name == "nt"

# Plain ASCII so every Windows console shows it correctly.
OK, WARN, FAIL, INFO = "[ OK ]", "[WARN]", "[FAIL]", "[INFO]"
failures = 0


def report(tag: str, text: str, fix: str = "") -> None:
    global failures
    if tag == FAIL:
        failures += 1
    print(f"  {tag} {text}")
    if fix:
        print(f"         -> {fix}")


def version_of(cmd: list[str]) -> str | None:
    exe = shutil.which(cmd[0])
    if not exe:
        return None
    try:
        out = subprocess.run(
            [exe, *cmd[1:]],
            capture_output=True,
            text=True,
            timeout=20,
            creationflags=0x08000000 if IS_WINDOWS else 0,  # CREATE_NO_WINDOW
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    if out.returncode != 0:  # e.g. the macOS "java" stub when no JDK is installed
        return None
    text = (out.stdout or "") + (out.stderr or "")
    return text.strip().splitlines()[0] if text.strip() else ""


def read_env(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) != 0


def main() -> int:
    print()
    print("CodeMind AI - setup check")
    print("-------------------------")

    print("Python")
    v = sys.version_info
    if v >= (3, 10):
        report(OK, f"Python {v.major}.{v.minor}.{v.micro}")
    else:
        report(FAIL, f"Python {v.major}.{v.minor} is too old", "Install Python 3.12 or newer from https://www.python.org")

    missing = [m for m in ("fastapi", "uvicorn", "google.genai", "pyflakes", "radon", "httpx", "dotenv")
               if importlib.util.find_spec(m) is None]
    if missing:
        report(FAIL, "Backend packages missing: " + ", ".join(missing),
               "Run: backend/.venv python -m pip install -r backend/requirements.txt (start.bat does this)")
    else:
        report(OK, "Backend packages installed")

    print("Node.js")
    node = version_of(["node", "--version"])
    if node is None:
        report(FAIL, "Node.js not found", "Install Node.js 22 LTS from https://nodejs.org")
    else:
        m = re.search(r"v?(\d+)\.(\d+)", node)
        major, minor = (int(m.group(1)), int(m.group(2))) if m else (0, 0)
        if (major, minor) >= (20, 19):
            report(OK, f"Node.js {node}")
        else:
            report(FAIL, f"Node.js {node} is too old (needs 20.19+)", "Install Node.js 22 LTS from https://nodejs.org")
    if (FRONTEND / "node_modules" / "vite").exists():
        report(OK, "Frontend packages installed")
    else:
        report(WARN, "Frontend packages not installed yet", "Run: cd frontend && npm ci (start.bat does this)")

    print("Compilers (for running Java and C on this computer)")
    javac, java = version_of(["javac", "-version"]), version_of(["java", "-version"])
    if javac and java:
        report(OK, f"Java: {javac}")
    else:
        report(WARN, "Java JDK not found - Java code can still be checked by the AI, or run via Judge0",
               "Install a JDK (e.g. https://adoptium.net) and make sure javac is on PATH")
    gcc = version_of(["gcc", "--version"])
    if gcc:
        report(OK, f"C: {gcc}")
    else:
        hint = ("Install MSYS2/MinGW-w64 (https://www.msys2.org) and add its bin folder to PATH"
                if IS_WINDOWS else "Install gcc (macOS: xcode-select --install, Linux: build-essential)")
        report(WARN, "gcc not found - C code can still be checked by the AI, or run via Judge0", hint)
    report(INFO, "Python code always runs in the browser (no install needed)")

    print("Settings (backend/.env)")
    env_path = BACKEND / ".env"
    if not env_path.exists():
        report(WARN, "backend/.env does not exist yet", "Copy backend/.env.example to backend/.env and add your keys")
    env = read_env(env_path)
    if env.get("GEMINI_API_KEY") or os.environ.get("GEMINI_API_KEY"):
        report(OK, "GEMINI_API_KEY is set (value hidden)")
    else:
        report(WARN, "GEMINI_API_KEY is empty - AI features will be off",
               "Get a free key at https://aistudio.google.com/apikey and put it in backend/.env")
    if env.get("JUDGE0_API_KEY") or os.environ.get("JUDGE0_API_KEY"):
        report(OK, "JUDGE0_API_KEY is set (value hidden)")
    else:
        report(INFO, "JUDGE0_API_KEY not set - fine locally; needed to run Java/C on Vercel")

    print("Ports")
    for port, name in ((8001, "backend"), (5173, "frontend")):
        if port_free(port):
            report(OK, f"Port {port} ({name}) is free")
        else:
            report(WARN, f"Port {port} ({name}) is already in use - is CodeMind AI already running?",
                   "Close the old CodeMind AI windows, or the app that uses this port")

    print()
    if failures:
        print(f"{failures} problem(s) must be fixed before CodeMind AI can start.")
        return 1
    print("Ready to start.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
