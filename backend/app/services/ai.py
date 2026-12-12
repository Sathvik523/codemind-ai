"""Google Gemini features: explanations, hints, fixes, test cases and complexity."""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Any

from pydantic import ValidationError

from ..config import settings
from ..schemas import Complexity, Diagnostic, Hint, Issue, TestCase

log = logging.getLogger("codemind.ai")

# Lite first: on the free tier it has far more daily quota than Flash.
FALLBACK_MODELS = ("gemini-3.5-flash-lite", "gemini-3.5-flash")
LANGUAGE_NAMES = {"python": "Python 3", "java": "Java", "c": "C (C11)"}


class AIUnavailable(Exception):
    """Raised when no API key is configured."""


class AIError(Exception):
    """Raised when Gemini fails or returns something unusable. The message is user-friendly."""


def is_configured() -> bool:
    return bool(settings.gemini_api_key)


# ---------------------------------------------------------------- core call

def _extract_json(text: str) -> dict[str, Any]:
    text = (text or "").strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if fenced:
        text = fenced.group(1).strip()
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        start, end = text.find("{"), text.rfind("}")
        if start == -1 or end <= start:
            raise AIError("The AI returned an unreadable answer. Please try again.") from None
        try:
            data = json.loads(text[start : end + 1])
        except json.JSONDecodeError:
            raise AIError("The AI returned an unreadable answer. Please try again.") from None
    if isinstance(data, list):
        # Some answers wrap the object in a list ([{...}]) or give the bare list instead of
        # {"tests": [...]}: unwrap the first case, keep the second under "_list".
        if len(data) == 1 and isinstance(data[0], dict) and not {"name", "level", "title"} & data[0].keys():
            return data[0]
        return {"_list": data}
    if not isinstance(data, dict):
        raise AIError("The AI returned an unexpected answer. Please try again.")
    return data


def _kind(exc: Exception) -> str:
    """Classify a Gemini error: key, daily_quota, rate_limit, busy, timeout or other."""
    text = str(exc)
    if "API_KEY_INVALID" in text or "API key not valid" in text or "PERMISSION_DENIED" in text:
        return "key"
    if "429" in text or "RESOURCE_EXHAUSTED" in text:
        return "daily_quota" if "PerDay" in text else "rate_limit"
    if "503" in text or "UNAVAILABLE" in text or "overloaded" in text.lower() or "high demand" in text.lower():
        return "busy"
    if "timed out" in text.lower() or "timeout" in text.lower():
        return "timeout"
    return "other"


MESSAGES = {
    "key": "The Gemini API key was rejected. Check GEMINI_API_KEY in backend/.env (or on Vercel).",
    "daily_quota": "Today's free Gemini quota is used up. It resets every day; to keep going now, "
    "use a key with billing enabled or set GEMINI_MODEL to a model with quota left.",
    "rate_limit": "Gemini's rate limit was reached. Wait a minute and try again.",
    "busy": "Gemini is very busy right now. Please try again in a few seconds.",
    "timeout": "Gemini took too long to answer. Please try again.",
    "other": "The AI service is unavailable right now. Please try again shortly.",
}
# When several models fail, report the most useful reason.
PRIORITY = ("key", "daily_quota", "rate_limit", "busy", "timeout", "other")


def _friendly(exc: Exception) -> str:
    return MESSAGES[_kind(exc)]


def _best_message(errors: list[Exception]) -> str:
    kinds = {_kind(e) for e in errors} or {"other"}
    return MESSAGES[next(k for k in PRIORITY if k in kinds)]


# Models whose daily free quota ran out: skip them until the quota resets (per server instance).
_exhausted_until: dict[str, float] = {}


def _retry_seconds(exc: Exception, default: float = 3600.0) -> float:
    match = re.search(r"retryDelay'?\"?:\s*'?\"?(\d+)s", str(exc))
    return float(match.group(1)) if match else default


def _models_to_try() -> list[str]:
    models = [settings.gemini_model] + [m for m in FALLBACK_MODELS if m != settings.gemini_model]
    now = time.time()
    available = [m for m in models if _exhausted_until.get(m, 0) <= now]
    return available or models  # if everything looks exhausted, try anyway (quotas may have reset)


def _generate(
    contents: Any,
    *,
    system: str | None = None,
    json_mode: bool,
    max_tokens: int,
    temperature: float,
    parse: Any = None,
) -> Any:
    """Call Gemini, trying fallback models if the configured one is unavailable.

    With `parse`, the answer text is passed through it (one retry if it raises AIError).
    """
    if not is_configured():
        raise AIUnavailable()

    from google import genai
    from google.genai import types

    client = genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(timeout=settings.ai_timeout_ms),
    )
    config = types.GenerateContentConfig(
        system_instruction=system,
        temperature=temperature,
        max_output_tokens=max_tokens,
        response_mime_type="application/json" if json_mode else None,
        thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.MINIMAL),
    )
    handle = parse or (lambda text: text)

    def call(model: str, cfg: Any) -> Any:
        response = client.models.generate_content(model=model, contents=contents, config=cfg)
        try:
            return handle(response.text or "")
        except AIError:
            # One retry for an unreadable answer before giving up.
            response = client.models.generate_content(model=model, contents=contents, config=cfg)
            return handle(response.text or "")

    errors: list[Exception] = []
    for model in _models_to_try():
        cfg = config
        busy_retried = False
        while True:
            try:
                return call(model, cfg)
            except AIError:
                raise
            except Exception as exc:  # noqa: BLE001 - classify and maybe retry
                errors.append(exc)
                kind = _kind(exc)
                log.warning("Gemini call failed (%s, %s): %s", model, kind, str(exc)[:300])
                if kind == "key":
                    raise AIError(MESSAGES["key"]) from exc
                if kind == "daily_quota":
                    _exhausted_until[model] = time.time() + _retry_seconds(exc)
                    break  # next model
                if kind == "busy" and not busy_retried:
                    busy_retried = True
                    time.sleep(1.5)  # short spikes in demand usually pass quickly
                    continue
                text = str(exc)
                if ("400" in text or "INVALID_ARGUMENT" in text) and cfg is config:
                    cfg = config.model_copy(update={"thinking_config": None})
                    continue  # maybe the model rejects thinking settings: retry without them
                break  # next model
    raise AIError(_best_message(errors))


def generate_json(prompt: str, *, max_tokens: int = 2048, temperature: float = 0.2) -> dict[str, Any]:
    """Ask Gemini for a JSON object."""
    return _generate(prompt, json_mode=True, max_tokens=max_tokens, temperature=temperature, parse=_extract_json)


def generate_text(contents: Any, *, system: str, max_tokens: int = 1200, temperature: float = 0.4) -> str:
    """Ask Gemini for a free-text (Markdown) answer."""

    def parse(text: str) -> str:
        if not text.strip():
            raise AIError("The AI returned an empty answer. Please try again.")
        return text.strip()

    return _generate(contents, system=system, json_mode=False, max_tokens=max_tokens,
                     temperature=temperature, parse=parse)


def _code_block(language: str, code: str, label: str = "CODE") -> str:
    numbered = "\n".join(f"{i:>4} | {line}" for i, line in enumerate(code.splitlines(), 1))
    return f"{label} ({LANGUAGE_NAMES[language]}), with line numbers:\n{numbered}\n"


def _diag_text(diagnostics: list[Diagnostic]) -> str:
    if not diagnostics:
        return "Tool diagnostics: none."
    lines = [f"- line {d.line} [{d.source}, {d.severity}]: {d.message}" for d in diagnostics[:40]]
    return "Tool diagnostics:\n" + "\n".join(lines)


def _strip_fence(code: str | None) -> str | None:
    if not code:
        return code
    m = re.match(r"^\s*```[\w+-]*\n(.*?)\n?```\s*$", code, re.S)
    return m.group(1) if m else code


# ---------------------------------------------------------------- features

def explain(language: str, code: str, diagnostics: list[Diagnostic]) -> tuple[str, list[Issue]]:
    prompt = f"""You are CodeMind AI, a friendly code reviewer for students.
Review the program below. Use the tool diagnostics, and also find logic errors, likely runtime
errors (index out of range, division by zero, null/None use, infinite loops, overflow, memory bugs),
and bad practices. Do not invent problems; if the code is correct, return an empty issues list.

{_code_block(language, code)}
{_diag_text(diagnostics)}

Answer with JSON only:
{{
  "summary": "one or two plain sentences about the code's overall state",
  "issues": [
    {{"line": <line number or null>, "severity": "error|warning|info",
      "category": "Syntax|Runtime|Logic|Style|Security|Performance",
      "title": "short title", "explanation": "what is wrong and why, in simple words"}}
  ]
}}
List the most important issues first (at most 8)."""
    data = generate_json(prompt, max_tokens=2048)
    issues = []
    for item in data.get("issues") or data.get("_list") or []:
        try:
            issues.append(Issue(**item))
        except (ValidationError, TypeError):
            continue
    return str(data.get("summary") or "Review complete."), issues


def hints(language: str, code: str, diagnostics: list[Diagnostic]) -> list[Hint]:
    prompt = f"""You are a patient programming tutor. The student's program below has a problem.
Write exactly 3 hints that lead the student to find and fix the most important problem themselves.
- Hint 1: a gentle nudge about WHERE to look (no solution).
- Hint 2: a guiding question about WHAT is wrong.
- Hint 3: a precise pointer to the fix, still without writing the corrected code.
Never include corrected code. If the program has no real problem, say so and give 3 tips to improve it.

{_code_block(language, code)}
{_diag_text(diagnostics)}

Answer with JSON only:
{{"hints": [{{"level": 1, "title": "short title", "text": "the hint"}}, ...]}}"""
    data = generate_json(prompt, max_tokens=1200, temperature=0.4)
    result = []
    for i, item in enumerate((data.get("hints") or data.get("_list") or [])[:3], 1):
        if isinstance(item, dict) and item.get("text"):
            result.append(Hint(level=i, title=str(item.get("title") or f"Hint {i}"), text=str(item["text"])))
    if not result:
        raise AIError("The AI did not return any hints. Please try again.")
    return result


def fix(language: str, code: str, diagnostics: list[Diagnostic]) -> tuple[str, str, list[str]]:
    prompt = f"""You are CodeMind AI. Correct the program below.
Fix every real bug (syntax, runtime and logic) while keeping the program's intent, structure, names,
input/output format and comments. Do not add new features. Return the COMPLETE corrected program.

{_code_block(language, code)}
{_diag_text(diagnostics)}

Answer with JSON only:
{{
  "fixed_code": "the complete corrected program, plain text, no line numbers, no markdown fences",
  "summary": "one or two sentences describing the fix",
  "changes": ["each change, e.g. 'Line 3: loop now stops at len(prices) to avoid IndexError'"]
}}"""
    data = generate_json(prompt, max_tokens=8192)
    fixed = _strip_fence(data.get("fixed_code"))
    if not fixed or not str(fixed).strip():
        raise AIError("The AI did not return corrected code. Please try again.")
    fixed = str(fixed)
    # Keep the original's final newline so the diff doesn't show a fake change on the last line.
    if code.endswith("\n") and not fixed.endswith("\n"):
        fixed += "\n"
    elif not code.endswith("\n"):
        fixed = fixed.rstrip("\n")
    changes = [str(c) for c in (data.get("changes") or []) if str(c).strip()]
    return fixed, str(data.get("summary") or "Corrected the program."), changes


def tests(language: str, code: str, fixed_code: str | None) -> tuple[list[TestCase], bool]:
    reference = (
        _code_block(language, fixed_code, "CORRECTED VERSION (use it to understand the intended behaviour)")
        if fixed_code
        else ""
    )
    prompt = f"""You are a software tester. Write test cases for the program below, based on what the
program is clearly MEANT to do (its intended, correct behaviour - not its bugs).
Each test gives the exact text sent to standard input and the exact standard output a CORRECT
program prints. Compute expected outputs carefully, step by step, matching the program's print
format exactly (spacing, punctuation, number formatting such as 80.0 vs 80).
- If the program reads input, write {settings.max_tests - 1} varied tests including edge cases.
- If the program reads NO input, write exactly 1 test with empty stdin.

{_code_block(language, code, "PROGRAM")}
{reference}
Answer with JSON only:
{{
  "reads_input": true or false,
  "tests": [{{"name": "short name", "stdin": "input text (use \\n between lines)",
              "expected_output": "exact expected stdout", "explanation": "what this test checks"}}]
}}"""
    data = generate_json(prompt, max_tokens=4096, temperature=0.1)
    cases = []
    for i, item in enumerate((data.get("tests") or data.get("_list") or [])[: settings.max_tests], 1):
        if not isinstance(item, dict) or item.get("expected_output") is None:
            continue
        cases.append(
            TestCase(
                name=str(item.get("name") or f"Test {i}"),
                stdin=str(item.get("stdin") or ""),
                expected_output=str(item["expected_output"]),
                explanation=str(item.get("explanation") or ""),
            )
        )
    if not cases:
        raise AIError("The AI did not return any test cases. Please try again.")
    return cases, bool(data.get("reads_input", any(c.stdin for c in cases)))


def complexity(language: str, code: str) -> Complexity:
    prompt = f"""You are an algorithms teacher. Analyse the time and space complexity of the program
below in Big-O notation, in terms of its input size (say what n means).
Name the bottlenecks. If a meaningfully faster or leaner version exists, give the complete improved
program (same input/output behaviour); otherwise set improved_code to null.

{_code_block(language, code)}

Answer with JSON only:
{{
  "time": "e.g. O(n^2)", "space": "e.g. O(n)",
  "explanation": "2-4 simple sentences: what n is and why the complexity is what it is",
  "bottlenecks": ["line X: nested loop over the list", ...],
  "improved_code": "complete improved program or null",
  "improved_time": "e.g. O(n) or null", "improved_space": "or null",
  "improvement_notes": "what changed and why it is faster, or null"
}}"""
    data = generate_json(prompt, max_tokens=6144)
    try:
        data["improved_code"] = _strip_fence(data.get("improved_code"))
        data["bottlenecks"] = [str(b) for b in data.get("bottlenecks") or []]
        return Complexity(**{k: v for k, v in data.items() if k in Complexity.model_fields})
    except (ValidationError, TypeError) as exc:
        raise AIError("The AI returned an incomplete complexity report. Please try again.") from exc


# ---------------------------------------------------------------- chat

CHAT_HISTORY_LIMIT = 12


def chat(language: str, code: str, messages: list[dict[str, str]], *, learning: bool,
         analysis_summary: str | None = None) -> str:
    """Answer the student's latest message about their current code."""
    rules = (
        "LEARNING MODE IS ON: do not write the corrected program or a full solution, and do not "
        "show the fixed line. Guide the student with questions, hints and concepts; tiny examples "
        "that are not their code are fine. If they insist, tell them to use the Fix tab."
        if learning
        else "You may show corrected code when it helps; keep snippets short and focused."
    )
    code_part = _code_block(language, code, "STUDENT'S CURRENT CODE") if code.strip() else "The editor is empty.\n"
    summary_part = f"Latest analysis summary: {analysis_summary}\n" if analysis_summary else ""
    system = f"""You are CodeMind AI, a friendly programming tutor inside a code-review app for students
learning Python, Java and C. Answer questions about the student's code below (it is the code in
their editor right now, so it may have changed since earlier messages).
- Be clear and encouraging. Keep answers short (under about 150 words) unless they ask for more.
- Use Markdown: short paragraphs, bullet lists, `inline code`, and fenced code blocks with a language tag.
- Refer to line numbers when you talk about their code, but never copy the "  3 | " line-number prefixes into code blocks.
- {rules}
- If a question is not about programming, answer briefly and steer back to their code.

{code_part}{summary_part}"""
    contents = [
        {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["content"]}]}
        for m in messages[-CHAT_HISTORY_LIMIT:]
    ]
    return generate_text(contents, system=system)

