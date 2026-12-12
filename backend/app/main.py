"""CodeMind AI API: FastAPI application."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.concurrency import run_in_threadpool

from .config import settings
from .routes import execution, github, review
from .services import ai, runner
from .services.languages import gcc_available, java_available

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-powered code review, learning hints, test generation, complexity analysis and execution.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(review.router)
app.include_router(execution.router)
app.include_router(github.router)


@app.get("/", include_in_schema=False)
def root() -> dict:
    return {"app": settings.APP_NAME, "version": settings.APP_VERSION, "docs": "/docs", "health": "/api/health"}


def _health() -> dict:
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "hosted": settings.is_hosted,
        "ai": {"configured": ai.is_configured(), "model": settings.gemini_model},
        "runners": {
            "python": "browser",
            "python_server": runner.runner_for("python"),
            "java": runner.runner_for("java"),
            "c": runner.runner_for("c"),
        },
        "compilers": {"java": java_available(), "c": gcc_available()},
        "judge0": {"configured": settings.judge0_configured},
        # The client id is public (it appears in the GitHub sign-in URL); the secret never leaves the server.
        "github": {"configured": settings.github_configured, "client_id": settings.github_client_id or None},
        "limits": {"max_code_bytes": settings.max_code_bytes, "run_timeout_seconds": settings.run_timeout_seconds},
    }


@app.get("/api/health", tags=["Health"])
async def health() -> dict:
    # Checking compilers starts processes, so keep it off the event loop.
    return await run_in_threadpool(_health)
