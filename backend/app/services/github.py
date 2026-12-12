"""Save a project to the user's own GitHub account.

Flow (no database, works on Vercel):
1. The browser sends the user to github.com to sign in and approve CodeMind AI.
2. GitHub sends them back to the frontend with a one-time `code`.
3. The frontend posts that code plus the files here. We swap the code for an access token,
   create the repository, upload the files, and then forget the token. It is never stored
   or sent to the browser.
"""

from __future__ import annotations

import base64
import logging
import re

import httpx

from ..config import settings

log = logging.getLogger("codemind.github")

HEADERS = {
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "CodeMind-AI",
}
MAX_NAME_TRIES = 5


class GitHubError(Exception):
    """A user-friendly error message."""


def _client() -> httpx.Client:
    """Separate function so tests can swap in a fake GitHub."""
    return httpx.Client(timeout=20.0, headers=HEADERS)


def clean_repo_name(name: str) -> str:
    """GitHub allows letters, digits, '-', '_' and '.'; everything else becomes '-'."""
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", name.strip()).strip("-.")
    return name[:90] or "codemind-project"


def exchange_code(http: httpx.Client, code: str, redirect_uri: str) -> str:
    response = http.post(
        f"{settings.github_url}/login/oauth/access_token",
        data={
            "client_id": settings.github_client_id,
            "client_secret": settings.github_client_secret,
            "code": code,
            "redirect_uri": redirect_uri,
        },
        headers={"Accept": "application/json"},
    )
    data = response.json() if response.content else {}
    token = data.get("access_token")
    if not token:
        error = data.get("error", "")
        log.warning("GitHub code exchange failed: %s", error or response.status_code)
        if error == "bad_verification_code":
            raise GitHubError("The GitHub sign-in expired or was already used. Please try again.")
        if error == "redirect_uri_mismatch":
            raise GitHubError("GitHub rejected the callback address. The OAuth app's callback URL must be "
                              "this site's address followed by /github/callback.")
        if error == "incorrect_client_credentials":
            raise GitHubError("GitHub rejected this server's app credentials (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).")
        raise GitHubError("GitHub sign-in failed. Please try again.")
    return token


def _create_repo(http: httpx.Client, auth: dict, name: str, description: str, private: bool) -> dict:
    base = clean_repo_name(name)
    for attempt in range(MAX_NAME_TRIES):
        candidate = base if attempt == 0 else f"{base}-{attempt + 1}"
        response = http.post(
            f"{settings.github_api_url}/user/repos",
            headers=auth,
            json={"name": candidate, "description": description[:300], "private": private, "auto_init": False},
        )
        if response.status_code == 201:
            return response.json()
        body = response.text
        if response.status_code == 422 and "already exists" in body:
            continue  # name taken: try name-2, name-3, ...
        log.warning("GitHub repo creation failed: %s %s", response.status_code, body[:300])
        if response.status_code in (401, 403, 404):
            raise GitHubError("GitHub did not allow CodeMind AI to create a repository. "
                              "Please approve the permission on GitHub and try again.")
        raise GitHubError("GitHub could not create the repository. Please try again.")
    raise GitHubError(f'You already have repositories named "{base}" to "{base}-{MAX_NAME_TRIES}". '
                      "Please choose another name.")


def publish(code: str, redirect_uri: str, name: str, description: str, private: bool,
            files: list[tuple[str, str]]) -> dict:
    """Create the repository and upload the files. Returns details for the frontend."""
    if not settings.github_configured:
        raise GitHubError("Saving to GitHub isn't set up on this server yet.")
    with _client() as http:
        try:
            token = exchange_code(http, code, redirect_uri)
            auth = {"Authorization": f"Bearer {token}"}
            repo = _create_repo(http, auth, name, description, private)
            owner, repo_name = repo["owner"]["login"], repo["name"]
            uploaded = []
            for path, content in files:
                response = http.put(
                    f"{settings.github_api_url}/repos/{owner}/{repo_name}/contents/{path}",
                    headers=auth,
                    json={
                        "message": f"Add {path} (saved from CodeMind AI)",
                        "content": base64.b64encode(content.encode("utf-8")).decode("ascii"),
                    },
                )
                if response.status_code not in (200, 201):
                    log.warning("GitHub upload of %s failed: %s %s", path, response.status_code, response.text[:200])
                    raise GitHubError(f"The repository was created, but uploading {path} failed. "
                                      f"Open {repo['html_url']} to check it.")
                uploaded.append(path)
        except httpx.HTTPError as exc:
            log.warning("GitHub request failed: %s", exc)
            raise GitHubError("Couldn't reach GitHub. Please check the connection and try again.") from exc
        finally:
            token = None  # noqa: F841 - forget the token as soon as we are done
    return {
        "url": repo["html_url"],
        "owner": owner,
        "name": repo_name,
        "private": bool(repo.get("private")),
        "files": uploaded,
    }
