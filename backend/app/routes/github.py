"""Save to GitHub: create a repository in the user's own account."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from ..schemas import GitHubPublishRequest, GitHubPublishResponse
from ..services import github

router = APIRouter(prefix="/api/github", tags=["GitHub"])


@router.post("/publish", response_model=GitHubPublishResponse)
async def publish(req: GitHubPublishRequest) -> GitHubPublishResponse:
    try:
        result = await run_in_threadpool(
            github.publish,
            req.code,
            req.redirect_uri,
            req.repo_name,
            req.description,
            req.private,
            [(f.path, f.content) for f in req.files],
        )
    except github.GitHubError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return GitHubPublishResponse(**result)
