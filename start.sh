#!/usr/bin/env bash
# CodeMind AI launcher for macOS and Linux (Windows: double-click start.bat).
# First run creates backend/.venv, installs packages and creates backend/.env.
# Press Ctrl+C to stop both servers.
set -euo pipefail
cd "$(dirname "$0")"

PY=""
for candidate in python3.13 python3.12 python3 python; do
  if command -v "$candidate" >/dev/null 2>&1; then PY="$candidate"; break; fi
done
[ -n "$PY" ] || { echo "[FAIL] Python 3.10+ not found. Install it from https://www.python.org"; exit 1; }
command -v node >/dev/null 2>&1 || { echo "[FAIL] Node.js not found. Install Node.js 22 LTS from https://nodejs.org"; exit 1; }

if [ ! -x backend/.venv/bin/python ]; then
  echo "[1/4] Creating Python environment in backend/.venv ..."
  "$PY" -m venv backend/.venv
fi
VPY="$PWD/backend/.venv/bin/python"

echo "[2/4] Installing backend packages ..."
"$VPY" -m pip install --disable-pip-version-check -q -r backend/requirements.txt

if [ ! -f backend/.env ]; then
  cp backend/.env.example backend/.env
  echo "[NOTE] Created backend/.env - add your GEMINI_API_KEY there, then run this script again."
  exit 0
fi

if [ ! -d frontend/node_modules/vite ]; then
  echo "[3/4] Installing frontend packages ..."
  (cd frontend && npm ci --no-audit --no-fund)
else
  echo "[3/4] Frontend packages found."
fi

echo "[4/4] Checking setup ..."
"$VPY" check_setup.py

(cd backend && exec "$VPY" -m uvicorn app.main:app --host 127.0.0.1 --port 8001) &
BACK=$!
(cd frontend && exec npm run dev) &
FRONT=$!
trap 'kill $BACK $FRONT 2>/dev/null; exit 0' INT TERM

for _ in $(seq 1 45); do
  curl -s -o /dev/null http://127.0.0.1:8001/api/health && break
  sleep 1
done
URL=http://localhost:5173
echo
echo "CodeMind AI is running at $URL  (Ctrl+C to stop)"
if [ -n "${CODEMIND_NO_BROWSER:-}" ]; then :; elif command -v open >/dev/null 2>&1; then open "$URL"; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true; fi
wait
