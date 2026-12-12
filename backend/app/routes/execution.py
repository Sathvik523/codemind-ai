"""Run code and run test cases (Java/C, and Python as a fallback to the in-browser runner)."""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool

from ..schemas import RunRequest, RunResult, RunTestsRequest, RunTestsResponse
from ..services import runner

router = APIRouter(prefix="/api", tags=["Run"])


@router.post("/run", response_model=RunResult)
async def run(req: RunRequest) -> RunResult:
    return await run_in_threadpool(runner.run, req.language, req.code, req.stdin)


@router.post("/run-tests", response_model=RunTestsResponse)
async def run_tests(req: RunTestsRequest) -> RunTestsResponse:
    results, which = await run_in_threadpool(runner.run_tests, req.language, req.code, req.tests)
    return RunTestsResponse(
        passed=sum(r.passed for r in results), total=len(results), results=results, runner=which
    )
