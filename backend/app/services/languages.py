"""Small helpers shared by the analysis and run services."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
from functools import lru_cache

IS_WINDOWS = os.name == "nt"

_JAVA_PUBLIC_CLASS = re.compile(r"^\s*public\s+(?:final\s+|abstract\s+)*class\s+([A-Za-z_$][\w$]*)", re.M)
_JAVA_ANY_CLASS = re.compile(r"^\s*(?:public\s+)?(?:final\s+|abstract\s+)*class\s+([A-Za-z_$][\w$]*)", re.M)


def java_main_class(code: str) -> str:
    """Name of the class to compile/run: the public class, else the first class, else Main."""
    match = _JAVA_PUBLIC_CLASS.search(code) or _JAVA_ANY_CLASS.search(code)
    return match.group(1) if match else "Main"


def java_for_main_file(code: str) -> str:
    """Make Java code runnable as Main.java (what Judge0 compiles).

    If the public class is not called Main, drop its `public` modifier and add a small
    Main class that calls its main method. The user's class name stays the same.
    """
    match = _JAVA_PUBLIC_CLASS.search(code)
    name = match.group(1) if match else java_main_class(code)
    if name == "Main":
        return code
    if match:
        start, end = match.span()
        code = code[:start] + match.group(0).replace("public", "", 1) + code[end:]
    return f"{code}\n\nclass Main {{\n    public static void main(String[] args) throws Exception {{\n        {name}.main(args);\n    }}\n}}\n"


def clean_env(workdir: str) -> dict[str, str]:
    """A minimal environment for compilers and user programs (no API keys or secrets)."""
    keep = ["PATH", "SYSTEMROOT", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT", "JAVA_HOME", "LANG", "LC_ALL"]
    env = {k: os.environ[k] for k in keep if k in os.environ}
    env.update(
        {
            "HOME": workdir,
            "USERPROFILE": workdir,
            "TMP": workdir,
            "TEMP": workdir,
            "TMPDIR": workdir,
            "PYTHONIOENCODING": "utf-8",
            "PYTHONUTF8": "1",
            "PYTHONDONTWRITEBYTECODE": "1",
        }
    )
    return env


@lru_cache(maxsize=8)
def tool_works(name: str, *args: str) -> bool:
    """True if a command exists and runs. (macOS ships a `javac` stub that fails without a JDK.)"""
    exe = shutil.which(name)
    if not exe:
        return False
    try:
        kwargs = {"creationflags": subprocess.CREATE_NO_WINDOW} if IS_WINDOWS else {}
        return subprocess.run([exe, *args], capture_output=True, timeout=20, **kwargs).returncode == 0
    except Exception:
        return False


def java_available() -> bool:
    return tool_works("javac", "-version") and tool_works("java", "-version")


def gcc_available() -> bool:
    return tool_works("gcc", "--version")
