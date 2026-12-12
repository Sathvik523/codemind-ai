"""Code review endpoints: analyze, hints (learning mode), fix, tests, complexity and chat."""

from __future__ import annotations

from typing import Callable, TypeVar

from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool

from ..schemas import (
    AnalyzeResponse,
    ChatRequest,
    ChatResponse,
    CodeRequest,
    ComplexityResponse,
    FixRequest,
    FixResponse,
    HintsRequest,
    HintsResponse,
    Issue,
    TestsRequest,
    TestsResponse,
)
from ..services import ai, analysis

router = APIRouter(prefix="/api", tags=["Review"])
T = TypeVar("T")

UNCONFIGURED = "AI features need a Gemini API key. Add GEMINI_API_KEY to backend/.env (or to Vercel) and restart."


def _ai(call: Callable[[], T]) -> tuple[T | None, str, str | None]:
    """Run an AI call. Returns (result, ai_status, message)."""
    try:
        return call(), "success", None
    except ai.AIUnavailable:
        return None, "unconfigured", UNCONFIGURED
    except ai.AIError as exc:
        return None, "error", str(exc)


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze(req: CodeRequest) -> AnalyzeResponse:
    diagnostics, tools, compiler_checked = await run_in_threadpool(analysis.static_check, req.language, req.code)
    result, status, message = await run_in_threadpool(
        _ai, lambda: ai.explain(req.language, req.code, diagnostics)
    )
    if result:
        summary, issues = result
        tools = [*tools, "gemini"]
    else:
        issues = [
            Issue(line=d.line, severity=d.severity, category="Compiler" if d.source in {"javac", "gcc"} else "Static analysis",
                  title=d.message[:80], explanation=d.message)
            for d in diagnostics
        ]
        summary = (
            f"Found {len(diagnostics)} problem(s) with {', '.join(tools)}." if diagnostics
            else "No problems found by the static checks."
        )
    if not compiler_checked:
        note = "No compiler is available on this server, so this review is AI-only."
        message = f"{message} {note}" if message else note
    has_problems = any(d.severity != "info" for d in diagnostics) or any(i.severity != "info" for i in issues)
    return AnalyzeResponse(
        language=req.language,
        status="issues_found" if has_problems else "clean",
        summary=summary,
        diagnostics=diagnostics,
        issues=issues,
        tools_used=tools,
        compiler_checked=compiler_checked,
        ai_status=status,
        ai_message=message,
    )


@router.post("/hints", response_model=HintsResponse)
async def hints(req: HintsRequest) -> HintsResponse:
    result, status, message = await run_in_threadpool(
        _ai, lambda: ai.hints(req.language, req.code, req.diagnostics)
    )
    return HintsResponse(hints=result or [], ai_status=status, ai_message=message)


@router.post("/fix", response_model=FixResponse)
async def fix(req: FixRequest) -> FixResponse:
    result, status, message = await run_in_threadpool(_ai, lambda: ai.fix(req.language, req.code, req.diagnostics))
    if not result:
        return FixResponse(
            fixed_code=None, summary="", changes=[], validation="not_checked",
            validation_message="", ai_status=status, ai_message=message,
        )
    fixed_code, summary, changes = result
    validation, validation_message = await run_in_threadpool(analysis.validates, req.language, fixed_code)
    return FixResponse(
        fixed_code=fixed_code, summary=summary, changes=changes, validation=validation,
        validation_message=validation_message, ai_status=status,
    )


@router.post("/tests", response_model=TestsResponse)
async def tests(req: TestsRequest) -> TestsResponse:
    result, status, message = await run_in_threadpool(
        _ai, lambda: ai.tests(req.language, req.code, req.fixed_code)
    )
    cases, reads_input = result or ([], False)
    return TestsResponse(tests=cases, reads_input=reads_input, ai_status=status, ai_message=message)


@router.post("/complexity", response_model=ComplexityResponse)
async def complexity(req: CodeRequest) -> ComplexityResponse:
    metrics, maintainability = (
        analysis.python_metrics(req.code) if req.language == "python" else ([], None)
    )
    result, status, message = await run_in_threadpool(_ai, lambda: ai.complexity(req.language, req.code))
    return ComplexityResponse(
        complexity=result, metrics=metrics, maintainability=maintainability,
        ai_status=status, ai_message=message,
    )


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest) -> ChatResponse:
    messages = [m.model_dump() for m in req.messages]
    result, status, message = await run_in_threadpool(
        _ai,
        lambda: ai.chat(req.language, req.code, messages, learning=req.learning,
                        analysis_summary=req.analysis_summary),
    )
    return ChatResponse(reply=result or "", ai_status=status, ai_message=message)

