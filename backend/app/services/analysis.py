"""Deterministic checks: Python syntax + pyflakes, javac for Java, gcc for C, radon metrics."""

from __future__ import annotations

import ast
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from pyflakes import checker as pyflakes_checker
from pyflakes import messages as pyflakes_messages

from ..schemas import Diagnostic, FunctionMetric
from .languages import IS_WINDOWS, clean_env, gcc_available, java_available, java_main_class

_JAVAC_LINE = re.compile(r"^(?P<file>[\w$]+\.java):(?P<line>\d+): (?P<kind>error|warning): (?P<msg>.+)$")
_GCC_LINE = re.compile(r"^main\.c:(?P<line>\d+):(?P<col>\d+): (?P<kind>fatal error|error|warning): (?P<msg>.+)$")

_PYFLAKES_ERRORS = (
    pyflakes_messages.UndefinedName,
    pyflakes_messages.UndefinedLocal,
    pyflakes_messages.UndefinedExport,
    pyflakes_messages.ReturnOutsideFunction,
    pyflakes_messages.YieldOutsideFunction,
    pyflakes_messages.ContinueOutsideLoop,
    pyflakes_messages.BreakOutsideLoop,
    pyflakes_messages.DuplicateArgument,
)


def _run(cmd: list[str], cwd: str, timeout: int = 25) -> subprocess.CompletedProcess[str]:
    kwargs = {"creationflags": subprocess.CREATE_NO_WINDOW} if IS_WINDOWS else {}
    return subprocess.run(
        cmd,
        cwd=cwd,
        env=clean_env(cwd),
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        **kwargs,
    )


def check_python(code: str) -> tuple[list[Diagnostic], list[str]]:
    try:
        tree = ast.parse(code, filename="main.py")
    except SyntaxError as exc:
        return [
            Diagnostic(
                line=exc.lineno or 1,
                column=exc.offset or 1,
                severity="error",
                message=f"SyntaxError: {exc.msg}",
                source="python",
            )
        ], ["python-ast"]

    found = pyflakes_checker.Checker(tree, filename="main.py")
    diagnostics = [
        Diagnostic(
            line=msg.lineno,
            column=(getattr(msg, "col", 0) or 0) + 1,
            severity="error" if isinstance(msg, _PYFLAKES_ERRORS) else "warning",
            message=msg.message % msg.message_args,
            source="pyflakes",
        )
        for msg in sorted(found.messages, key=lambda m: m.lineno)
    ]
    return diagnostics, ["python-ast", "pyflakes"]


def check_java(code: str) -> tuple[list[Diagnostic], list[str]] | None:
    """Compile with javac. Returns None when no working JDK is installed."""
    if not java_available():
        return None
    with tempfile.TemporaryDirectory(prefix="codemind_javac_") as tmp:
        name = java_main_class(code)
        Path(tmp, f"{name}.java").write_text(code, encoding="utf-8")
        javac = shutil.which("javac") or "javac"
        proc = _run([javac, "-encoding", "UTF-8", "-Xlint:all", "-d", tmp, f"{name}.java"], tmp)
    diagnostics = []
    for line in (proc.stderr + proc.stdout).splitlines():
        m = _JAVAC_LINE.match(line.strip())
        if m:
            diagnostics.append(
                Diagnostic(
                    line=int(m["line"]),
                    severity="error" if m["kind"] == "error" else "warning",
                    message=m["msg"],
                    source="javac",
                )
            )
    if proc.returncode != 0 and not any(d.severity == "error" for d in diagnostics):
        detail = (proc.stderr or proc.stdout).strip().splitlines()
        diagnostics.append(
            Diagnostic(line=1, severity="error", message=detail[0] if detail else "Compilation failed.", source="javac")
        )
    return diagnostics, ["javac"]


def check_c(code: str) -> tuple[list[Diagnostic], list[str]] | None:
    """Check with gcc -fsyntax-only. Returns None when gcc is not installed."""
    if not gcc_available():
        return None
    with tempfile.TemporaryDirectory(prefix="codemind_gcc_") as tmp:
        Path(tmp, "main.c").write_text(code, encoding="utf-8")
        gcc = shutil.which("gcc") or "gcc"
        proc = _run([gcc, "-fsyntax-only", "-Wall", "-Wextra", "-std=c11", "main.c"], tmp)
    diagnostics = []
    for line in (proc.stderr + proc.stdout).splitlines():
        m = _GCC_LINE.match(line.strip())
        if m:
            diagnostics.append(
                Diagnostic(
                    line=int(m["line"]),
                    column=int(m["col"]),
                    severity="warning" if m["kind"] == "warning" else "error",
                    message=m["msg"],
                    source="gcc",
                )
            )
    return diagnostics, ["gcc"]


def static_check(language: str, code: str) -> tuple[list[Diagnostic], list[str], bool]:
    """Returns (diagnostics, tools_used, compiler_checked)."""
    if language == "python":
        diags, tools = check_python(code)
        return diags, tools, True
    result = check_java(code) if language == "java" else check_c(code)
    if result is None:
        return [], [], False
    return result[0], result[1], True


def validates(language: str, code: str) -> tuple[str, str]:
    """Check that (AI-corrected) code compiles. Returns (validation, message)."""
    diags, _, checked = static_check(language, code)
    if not checked:
        return "not_checked", "No compiler on this server, so the fix was not compiled. Run it to check."
    errors = [d for d in diags if d.severity == "error"]
    if errors:
        return "invalid", f"Line {errors[0].line}: {errors[0].message}"
    tool = {"python": "Python parser", "java": "javac", "c": "gcc"}[language]
    return "valid", f"Checked with {tool}: no errors."


def python_metrics(code: str) -> tuple[list[FunctionMetric], float | None]:
    """Cyclomatic complexity per function and the maintainability index (radon)."""
    try:
        from radon.complexity import cc_rank, cc_visit
        from radon.metrics import mi_visit

        blocks = cc_visit(code)
        metrics = [
            FunctionMetric(name=b.name, line=b.lineno, cyclomatic=b.complexity, rank=cc_rank(b.complexity))
            for b in sorted(blocks, key=lambda b: b.lineno)
        ]
        return metrics, round(mi_visit(code, multi=True), 1)
    except Exception:  # syntax errors etc.: metrics are optional
        return [], None
