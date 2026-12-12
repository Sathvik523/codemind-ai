# CodeMind AI

**Find the bug. Understand it. Fix it. Prove it.**

CodeMind AI is a code-review workspace for students learning **Python, Java and C**.
It checks your code with real compilers and Google Gemini, guides you with step-by-step hints,
writes tests that prove the fix works, and tells you how fast your code really is.

![Home](docs/screenshots/home.jpg)

## Features

| | Feature | What it does |
|---|---|---|
| 🔍 | **Real analysis** | Compiler and static checks (Python parser + pyflakes, `javac`, `gcc`) find the errors; Gemini explains each one in plain words. Problems are underlined in the editor. |
| 💡 | **Learning mode** | Three hints, from gentle to specific, that lead you to the bug yourself. The fix stays locked until you ask for it. |
| 🪄 | **Verified AI fix** | A corrected version that keeps your style, shown as a diff with every change explained, and checked by the compiler before you see it. |
| 🧪 | **Tests that prove it** | Gemini writes test cases; they run against **your original code and the fixed code** side by side (for example 0/5 vs 5/5). |
| 💬 | **AI tutor chat** | Ask anything about the code in your editor ("why does line 3 crash?", "explain this loop"). In learning mode the tutor guides you with questions instead of handing over the answer. |
| ⚡ | **Complexity feedback** | Big-O time and space, the exact bottlenecks, a faster version when one exists, and real metrics (cyclomatic complexity, maintainability index) for Python. |
| ▶️ | **Run anywhere** | Python runs **in your browser** (WebAssembly). Java and C run with the computer's own compilers, or with Judge0 online. Program input (stdin) is supported. |
| 📁 | **Save to GitHub** | One click creates a new repository in *your own* GitHub account with the code (original or fixed) and a README report of the review, fix, test results and complexity. You sign in on github.com; CodeMind never sees your password and doesn't keep access. |
| 📊 | **History & progress** | Every review is saved in your browser, with stats: languages, your most common mistakes, hints used, fixes proven by tests. Open any review to see its results again. |
| 🌓 | Light & dark theme, file upload, keyboard shortcuts (`Ctrl+Enter` run, `Ctrl+Shift+Enter` analyze). |

| Hints first | Fix as a diff | Tests: original vs fixed |
|---|---|---|
| ![Hints](docs/screenshots/hints.jpg) | ![Fix](docs/screenshots/fix.jpg) | ![Tests](docs/screenshots/tests.jpg) |

| Analysis | AI tutor chat | History (dark theme) |
|---|---|---|
| ![Analysis](docs/screenshots/analysis.jpg) | ![Chat](docs/screenshots/chat.jpg) | ![History](docs/screenshots/history-dark.jpg) |

## How code is run

| Language | On your computer (`start.bat`) | On Vercel |
|---|---|---|
| Python | In the browser (Pyodide) | In the browser (Pyodide) |
| Java | Your JDK (`javac`/`java`) | Judge0 (needs `JUDGE0_API_KEY`) |
| C | Your `gcc` | Judge0 (needs `JUDGE0_API_KEY`) |

If a compiler is missing, everything else still works: the AI still analyzes, hints, fixes and
measures the code; only running it is unavailable, and the app says so clearly.

---

## Quick start on Windows

**You need:** [Python 3.12+](https://www.python.org/downloads/) (tick *"Add python.exe to PATH"*),
[Node.js 22 LTS](https://nodejs.org), and a free [Gemini API key](https://aistudio.google.com/apikey).
Optional for running Java/C: a JDK ([Adoptium](https://adoptium.net)) and gcc ([MSYS2 / MinGW-w64](https://www.msys2.org)).

1. Download or clone this repository.
2. Double-click **`start.bat`**.
3. On the first run Notepad opens `backend\.env`: paste your key after `GEMINI_API_KEY=`, save, close Notepad.
4. The browser opens **http://localhost:5173**. Done.

`start.bat` creates the Python environment, installs everything, checks your setup
(it prints `[ OK ]`, `[WARN]` or `[FAIL]` for each item), starts the backend and the frontend
in two windows and opens the browser. Next time it starts in a few seconds.
**To stop:** close the two "CodeMind AI" windows.

You can run the setup check on its own at any time: `python check_setup.py`.

## Quick start on macOS / Linux

```bash
./start.sh
```

The first run creates `backend/.env`; add your Gemini key there and run `./start.sh` again.
Press `Ctrl+C` to stop.

## Manual start (any OS)

```bash
# Backend (port 8001)
cd backend
python -m venv .venv
.venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env          # macOS/Linux: cp .env.example .env  - then add your key
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

```bash
# Frontend (port 5173), in a second terminal
cd frontend
npm ci
npm run dev
```

## Settings (`backend/.env`)

| Variable | Needed | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | Yes | Google Gemini key for all AI features. |
| `GEMINI_MODEL` | No | Default `gemini-3.5-flash-lite` (fast, more free quota). `gemini-3.5-flash` is the backup; on the free tier it allows only a few requests per day. |
| `CORS_ORIGINS` | On Vercel | Website addresses allowed to call the API (comma-separated). |
| `CORS_ORIGIN_REGEX` | No | Extra allowed origins as a regex, e.g. Vercel preview URLs. |
| `LOCAL_RUNNER` | No | `on` (default) uses this computer's compilers; always off on Vercel. |
| `JUDGE0_API_KEY` | On Vercel, for Java/C | Free key from [Judge0 CE on RapidAPI](https://rapidapi.com/judge0-official/api/judge0-ce). |
| `GITHUB_CLIENT_ID` | For Save to GitHub | From your GitHub OAuth app (see below). |
| `GITHUB_CLIENT_SECRET` | For Save to GitHub | From your GitHub OAuth app. Server only, never put it in the frontend. |
| `RUN_TIMEOUT_SECONDS` | No | Time limit for one program run (default 6). |

`.env` files are git-ignored. **Never commit API keys.**

---

## Deploy to Vercel

The app is deployed as **two Vercel projects from the same repository**: one for the backend,
one for the frontend.

### 1. Backend

1. In Vercel: **Add New → Project**, import this repository.
2. **Root Directory:** `backend`. Framework preset: *Other*. Leave the build settings empty.
3. **Environment Variables:**
   - `GEMINI_API_KEY` = your key
   - `JUDGE0_API_KEY` = your RapidAPI key (to run Java and C online)
   - `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` (optional, for Save to GitHub, see below)
   - `CORS_ORIGINS` = the frontend address from step 2, e.g. `https://codemind-ai.vercel.app` (no trailing slash; you can add it after step 2 and redeploy)
4. Deploy, then open `https://<your-backend>.vercel.app/api/health`. It should show `"status":"ok"` and `"ai":{"configured":true,...}`.

### 2. Frontend

1. **Add New → Project**, import the same repository again.
2. **Root Directory:** `frontend`. Framework preset: *Vite*.
3. **Environment Variable:** `VITE_API_BASE_URL` = the backend address, e.g. `https://codemind-ai-api.vercel.app` (no trailing slash).
4. Deploy and open the site. The navbar chip should say **AI ready**.

If you change `VITE_API_BASE_URL`, redeploy the frontend (Vite reads it at build time).
If you change `CORS_ORIGINS`, redeploy the backend.

### Setting up Save to GitHub (free)

1. On GitHub: **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. **Homepage URL:** your frontend address, e.g. `https://codemind-ai.vercel.app`.
3. **Authorization callback URL:** the same address followed by `/github/callback`,
   e.g. `https://codemind-ai.vercel.app/github/callback` (it must match exactly).
4. Click **Register application**, then **Generate a new client secret**.
5. In the **backend** Vercel project, add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, then redeploy.
   `/api/health` should show `"github":{"configured":true,...}`.

For local use, make a second OAuth app with the callback `http://localhost:5173/github/callback`
(an OAuth app has one callback URL) and put its values in `backend/.env`.

### Getting a Judge0 key (free)

1. Sign in at [rapidapi.com](https://rapidapi.com) and open **Judge0 CE**.
2. Subscribe to the **Basic (free)** plan.
3. Copy the `X-RapidAPI-Key` value into `JUDGE0_API_KEY`.

---

## Project structure

```
codemind-ai/
├── start.bat / start.sh      one-click launchers
├── check_setup.py            setup report (never prints secrets)
├── backend/                  FastAPI
│   ├── app/
│   │   ├── main.py           app, CORS, /api/health
│   │   ├── config.py         settings from .env / environment
│   │   ├── schemas.py        request and response models
│   │   ├── routes/           review.py (analyze, hints, fix, tests, complexity, chat), execution.py (run)
│   │   └── services/         analysis.py, ai.py (Gemini), runner.py (local + Judge0), languages.py
│   ├── api/index.py          Vercel entry point
│   └── tests/                pytest suite
├── frontend/                 React + Vite
│   ├── public/py-worker.js   Python in the browser (Pyodide, Web Worker)
│   └── src/
│       ├── pages/            Home, Workspace, History, NotFound
│       ├── components/       Navbar, toasts, workspace panels, Monaco editor
│       ├── lib/              api, execution, history (localStorage), theme, health
│       └── styles/
└── .github/workflows/ci.yml  tests + build on Windows and Ubuntu
```

### API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | Status, AI model, available runners |
| POST | `/api/analyze` | Compiler checks + AI explanation |
| POST | `/api/hints` | Three progressive hints |
| POST | `/api/fix` | Fixed code + changes, compiler-validated |
| POST | `/api/tests` | AI-generated test cases |
| POST | `/api/complexity` | Big-O, bottlenecks, faster version, metrics |
| POST | `/api/chat` | Tutor chat about the current code |
| POST | `/api/github/publish` | Create a repository in the user's GitHub account and upload the files |
| POST | `/api/run` | Run code with stdin |
| POST | `/api/run-tests` | Run code against test cases |

## Tests

```bash
cd backend && python -m pip install -r requirements-dev.txt && python -m pytest -q
cd frontend && npm run lint && npm run build
```

GitHub Actions runs both on **Windows and Ubuntu** for every push.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Today's free Gemini quota is used up" | The free tier has a daily request limit per model. Wait for the reset, or use a key with billing enabled in Google AI Studio. |
| Navbar says **AI key missing** | Add `GEMINI_API_KEY` to `backend/.env` and restart. |
| Navbar says **Server offline** | The backend window is closed or crashed; run `start.bat` again and read the backend window. |
| "Python was not found" on Windows | Reinstall Python with *Add python.exe to PATH*, or turn off the Microsoft Store "python" alias (Settings → Apps → App execution aliases). |
| Java/C say "not available" | Install a JDK / gcc and reopen the terminal, or set `JUDGE0_API_KEY`. |
| Port 8001 or 5173 in use | Close old CodeMind AI windows. |
| Python run is slow the first time | The browser downloads Python once (~10 MB); later runs are instant. |
