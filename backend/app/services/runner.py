"""Run programs: on this machine's compilers (local) or on Judge0 (hosted).

Python normally runs in the browser (Pyodide); the server runs Java and C, and Python only as
a fallback. On Vercel the local runner is always off: only Judge0 is used there.
"""

from __future__ import annotations

import base64
import os
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import httpx

from ..config import settings
from ..schemas import RunResult, TestCase, TestResult
from .languages import IS_WINDOWS, clean_env, gcc_available, java_available, java_for_main_file, java_main_class

JUDGE0_LANGUAGE_IDS = {"python": 71, "java": 62, "c": 50}  # Judge0 CE: Python 3.8, OpenJDK 13, GCC 9.2


def _truncate(text: str) -> str:
    limit = settings.max_output_chars
    return text if len(text) <= limit else text[:limit] + f"\n... [output cut at {limit} characters]"


def normalize_output(text: str) -> str:
    """Compare outputs line by line, ignoring trailing spaces and trailing blank lines."""
    lines = [line.rstrip() for line in (text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


# ---------------------------------------------------------------- choosing a runner

def local_available(language: str) -> bool:
    if not settings.local_runner_enabled:
        return False
    if language == "python":
        return True
    return java_available() if language == "java" else gcc_available()


def runner_for(language: str) -> str:
    """'local', 'judge0' or 'none'."""
    if local_available(language):
        return "local"
    if settings.judge0_configured:
        return "judge0"
    return "none"


def _unavailable(language: str) -> RunResult:
    if settings.is_hosted:
        message = (
            "Running Java and C online needs a Judge0 key: add JUDGE0_API_KEY to the backend's "
            "environment variables on Vercel and redeploy."
        )
    else:
        tool = {"java": "a JDK (javac and java)", "c": "gcc (MinGW-w64 on Windows)", "python": "Python"}[language]
        message = f"To run {language.title()} here, install {tool} and restart, or set JUDGE0_API_KEY in backend/.env."
    return RunResult(status="unavailable", runner="none", message=message)


# ---------------------------------------------------------------- local runner

def _kill(proc: subprocess.Popen) -> None:
    try:
        if IS_WINDOWS:
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                capture_output=True,
                creationflags=subprocess.CREATE_NO_WINDOW,
            )
        else:
            proc.kill()
    except Exception:
        pass


def _exec(cmd: list[str], cwd: str, stdin: str, timeout: float) -> tuple[int | None, str, str, bool, float]:
    """Run a command with a time limit. Returns (exit_code, stdout, stderr, timed_out, ms)."""
    kwargs = {"creationflags": subprocess.CREATE_NO_WINDOW} if IS_WINDOWS else {}
    start = time.perf_counter()
    proc = subprocess.Popen(
        cmd,
        cwd=cwd,
        env=clean_env(cwd),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        **kwargs,
    )
    try:
        out, err = proc.communicate(input=stdin, timeout=timeout)
        timed_out = False
    except subprocess.TimeoutExpired:
        _kill(proc)
        out, err = proc.communicate()
        timed_out = True
    ms = round((time.perf_counter() - start) * 1000, 1)
    # Show "main.py" in tracebacks, not this server's temporary folder.
    for prefix in sorted({cwd + os.sep, str(Path(cwd).resolve()) + os.sep}, key=len, reverse=True):
        out, err = (out or "").replace(prefix, ""), (err or "").replace(prefix, "")
    return proc.returncode, _truncate(out), _truncate(err), timed_out, ms


def _finish(code: int | None, out: str, err: str, timed_out: bool, ms: float, compile_output: str = "") -> RunResult:
    if timed_out:
        return RunResult(
            status="timeout", stdout=out, stderr=err, compile_output=compile_output, time_ms=ms, runner="local",
            message=f"Stopped after {settings.run_timeout_seconds} seconds (possible infinite loop or waiting for input).",
        )
    return RunResult(
        status="success" if code == 0 else "runtime_error",
        stdout=out, stderr=err, compile_output=compile_output, exit_code=code, time_ms=ms, runner="local",
    )


def run_local(language: str, code: str, stdin: str = "") -> RunResult:
    timeout = settings.run_timeout_seconds
    with tempfile.TemporaryDirectory(prefix="codemind_run_") as tmp:
        if language == "python":
            Path(tmp, "main.py").write_text(code, encoding="utf-8")
            return _finish(*_exec([sys.executable, "-I", "-X", "utf8", "main.py"], tmp, stdin, timeout))

        if language == "java":
            name = java_main_class(code)
            Path(tmp, f"{name}.java").write_text(code, encoding="utf-8")
            javac, java = shutil.which("javac") or "javac", shutil.which("java") or "java"
            rc, out, err, to, _ = _exec([javac, "-encoding", "UTF-8", "-d", tmp, f"{name}.java"], tmp, "", 30)
            if to or rc != 0:
                return RunResult(status="compile_error", compile_output=(err or out).strip(), runner="local")
            cmd = [java, "-Xmx256m", "-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8",
                   "-Dstderr.encoding=UTF-8", "-cp", tmp, name]
            return _finish(*_exec(cmd, tmp, stdin, timeout + 2))  # extra time for JVM start-up

        exe = "main.exe" if IS_WINDOWS else "main"
        Path(tmp, "main.c").write_text(code, encoding="utf-8")
        gcc = shutil.which("gcc") or "gcc"
        rc, out, err, to, _ = _exec([gcc, "main.c", "-std=c11", "-O1", "-o", exe, "-lm"], tmp, "", 30)
        if to or rc != 0:
            return RunResult(status="compile_error", compile_output=(err or out).strip(), runner="local")
        return _finish(*_exec([str(Path(tmp, exe))], tmp, stdin, timeout))


# ---------------------------------------------------------------- Judge0

def _b64(text: str) -> str:
    return base64.b64encode(text.encode("utf-8")).decode("ascii")


def _unb64(value: str | None) -> str:
    if not value:
        return ""
    try:
        return base64.b64decode(value).decode("utf-8", errors="replace")
    except Exception:
        return value


def _judge0_headers() -> dict[str, str]:
    headers = {"Content-Type": "application/json"}
    host = urlparse(settings.judge0_url).hostname or ""
    if "rapidapi.com" in host:
        headers.update({"X-RapidAPI-Key": settings.judge0_api_key, "X-RapidAPI-Host": host})
    elif settings.judge0_api_key:
        headers["X-Auth-Token"] = settings.judge0_api_key
    return headers


def run_judge0(language: str, code: str, stdin: str = "") -> RunResult:
    source = java_for_main_file(code) if language == "java" else code
    payload = {
        "language_id": JUDGE0_LANGUAGE_IDS[language],
        "source_code": _b64(source),
        "stdin": _b64(stdin),
        "cpu_time_limit": settings.run_timeout_seconds,
        "wall_time_limit": settings.run_timeout_seconds + 4,
    }
    try:
        resp = httpx.post(
            f"{settings.judge0_url}/submissions",
            params={"base64_encoded": "true", "wait": "true"},
            json=payload,
            headers=_judge0_headers(),
            timeout=settings.run_timeout_seconds + 25,
        )
    except httpx.HTTPError:
        return RunResult(status="error", runner="judge0", message="Could not reach the Judge0 code runner. Try again.")

    if resp.status_code in (401, 403):
        return RunResult(status="error", runner="judge0", message="The Judge0 API key was rejected. Check JUDGE0_API_KEY.")
    if resp.status_code == 429:
        return RunResult(status="error", runner="judge0", message="The Judge0 daily limit was reached. Try again later.")
    if resp.status_code >= 400:
        return RunResult(status="error", runner="judge0", message=f"Judge0 returned an error ({resp.status_code}).")

    data = resp.json()
    status_id = (data.get("status") or {}).get("id", 0)
    stdout, stderr = _truncate(_unb64(data.get("stdout"))), _truncate(_unb64(data.get("stderr")))
    compile_output = _unb64(data.get("compile_output")).strip()
    time_ms = round(float(data["time"]) * 1000, 1) if data.get("time") else None
    common = {"stdout": stdout, "stderr": stderr, "compile_output": compile_output, "time_ms": time_ms, "runner": "judge0"}

    if status_id in (1, 2):  # still queued: wait=true normally avoids this
        return RunResult(status="error", message="Judge0 is busy. Please try again.", **common)
    if status_id in (3, 4):
        return RunResult(status="success", exit_code=data.get("exit_code") or 0, **common)
    if status_id == 5:
        return RunResult(status="timeout", message=f"Stopped after {settings.run_timeout_seconds} seconds.", **common)
    if status_id == 6:
        return RunResult(status="compile_error", **common)
    if 7 <= status_id <= 12:
        return RunResult(
            status="runtime_error", exit_code=data.get("exit_code"),
            message=(data.get("status") or {}).get("description"), **common,
        )
    return RunResult(status="error", message=(data.get("status") or {}).get("description") or "Judge0 error.", **common)


# ---------------------------------------------------------------- public API

def run(language: str, code: str, stdin: str = "") -> RunResult:
    which = runner_for(language)
    if which == "local":
        return run_local(language, code, stdin)
    if which == "judge0":
        return run_judge0(language, code, stdin)
    return _unavailable(language)


def run_tests(language: str, code: str, tests: list[TestCase]) -> tuple[list[TestResult], str]:
    which = runner_for(language)
    if which == "none":
        unavailable = _unavailable(language)
        return [
            TestResult(name=t.name, passed=False, expected_output=t.expected_output, actual_output="",
                       status="unavailable", message=unavailable.message)
            for t in tests
        ], "none"

    def one(test: TestCase) -> TestResult:
        result = run(language, code, test.stdin)
        actual = result.stdout
        passed = result.status == "success" and normalize_output(actual) == normalize_output(test.expected_output)
        message = result.message or (result.compile_output or result.stderr or "").strip()[:500] or None
        return TestResult(
            name=test.name, passed=passed, expected_output=test.expected_output,
            actual_output=actual, status=result.status, message=message,
        )

    # Java compiles each time; keep parallelism modest so a laptop stays responsive.
    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(one, tests)), which
