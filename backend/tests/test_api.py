"""API tests. AI and Judge0 are mocked; local runs use this machine's Python (and gcc/JDK if present)."""

from __future__ import annotations

import base64
import os
from unittest.mock import patch

import pytest

from app.schemas import Complexity, Hint, Issue, TestCase
from app.services import ai, runner
from app.services.languages import gcc_available, java_available, java_for_main_file, java_main_class

BUGGY = (
    "def apply_discounts(prices, pct):\n"
    "    out = []\n"
    "    for i in range(len(prices) + 1):\n"
    "        out.append(round(prices[i] * (1 - pct / 100), 2))\n"
    "    return out\n\n"
    "print(apply_discounts([100, 250, 75], 20))\n"
)
FIXED = BUGGY.replace("len(prices) + 1", "len(prices)")


# ---------------------------------------------------------------- health & validation

def test_health(client):
    data = client.get("/api/health").json()
    assert data["status"] == "ok"
    assert data["ai"]["configured"] is False
    assert data["runners"]["python"] == "browser"
    assert data["runners"]["python_server"] == "local"
    assert data["hosted"] is False


def test_rejects_empty_and_oversized_code(client):
    assert client.post("/api/analyze", json={"language": "python", "code": "   "}).status_code == 422
    big = "x = 1\n" * 20000
    assert client.post("/api/analyze", json={"language": "python", "code": big}).status_code == 422
    assert client.post("/api/analyze", json={"language": "rust", "code": "fn main(){}"}).status_code == 422


# ---------------------------------------------------------------- analysis

def test_python_syntax_error_is_reported(client):
    data = client.post("/api/analyze", json={"language": "python", "code": "def f(:\n    pass\n"}).json()
    assert data["status"] == "issues_found"
    assert data["diagnostics"][0]["severity"] == "error"
    assert data["diagnostics"][0]["message"].startswith("SyntaxError")
    assert data["ai_status"] == "unconfigured"
    assert data["issues"], "tool diagnostics should become issues when AI is off"


def test_pyflakes_finds_undefined_name(client):
    data = client.post("/api/analyze", json={"language": "python", "code": "print(totl)\n"}).json()
    diag = data["diagnostics"][0]
    assert diag["source"] == "pyflakes" and diag["severity"] == "error" and diag["line"] == 1
    assert "totl" in diag["message"]


def test_clean_python_code(client):
    data = client.post("/api/analyze", json={"language": "python", "code": "print('hi')\n"}).json()
    assert data["status"] == "clean"
    assert data["diagnostics"] == []


def test_analyze_uses_ai_explanations(client):
    issue = Issue(line=3, severity="error", category="Runtime", title="Off by one", explanation="Index past end.")
    with patch.object(ai, "explain", return_value=("Loop goes too far.", [issue])):
        data = client.post("/api/analyze", json={"language": "python", "code": BUGGY}).json()
    assert data["ai_status"] == "success"
    assert data["summary"] == "Loop goes too far."
    assert data["issues"][0]["title"] == "Off by one"
    assert "gemini" in data["tools_used"]
    assert data["status"] == "issues_found"


def test_ai_error_message_is_returned(client):
    with patch.object(ai, "explain", side_effect=ai.AIError("Gemini's rate limit was reached.")):
        data = client.post("/api/analyze", json={"language": "python", "code": BUGGY}).json()
    assert data["ai_status"] == "error"
    assert "rate limit" in data["ai_message"]


@pytest.mark.skipif(not gcc_available(), reason="gcc not installed")
def test_c_compiler_diagnostics(client):
    code = "#include <stdio.h>\nint main(void) {\n    printf(\"hi\\n\");\n    return 0\n}\n"
    data = client.post("/api/analyze", json={"language": "c", "code": code}).json()
    assert data["compiler_checked"] is True
    assert any(d["source"] == "gcc" and d["severity"] == "error" and d["line"] == 4 for d in data["diagnostics"])


@pytest.mark.skipif(not java_available(), reason="JDK not installed")
def test_java_compiler_diagnostics(client):
    code = "public class Hello {\n  public static void main(String[] a) {\n    int x = \"s\";\n  }\n}\n"
    data = client.post("/api/analyze", json={"language": "java", "code": code}).json()
    assert any(d["source"] == "javac" and d["severity"] == "error" and d["line"] == 3 for d in data["diagnostics"])


# ---------------------------------------------------------------- hints, fix, tests, complexity

def test_hints_unconfigured(client):
    data = client.post("/api/hints", json={"language": "python", "code": BUGGY}).json()
    assert data["ai_status"] == "unconfigured"
    assert data["hints"] == []
    assert "GEMINI_API_KEY" in data["ai_message"]


def test_hints_success(client):
    hints = [Hint(level=i, title=f"H{i}", text=f"hint {i}") for i in (1, 2, 3)]
    with patch.object(ai, "hints", return_value=hints):
        data = client.post("/api/hints", json={"language": "python", "code": BUGGY}).json()
    assert [h["level"] for h in data["hints"]] == [1, 2, 3]


def test_fix_is_validated(client):
    with patch.object(ai, "fix", return_value=(FIXED, "Fixed the loop.", ["Line 3: range"])):
        data = client.post("/api/fix", json={"language": "python", "code": BUGGY}).json()
    assert data["fixed_code"] == FIXED
    assert data["validation"] == "valid"

    with patch.object(ai, "generate_json", return_value={"fixed_code": FIXED.rstrip("\n"), "summary": "s", "changes": []}):
        assert ai.fix("python", BUGGY, [])[0] == FIXED  # final newline kept like the original

    with patch.object(ai, "fix", return_value=("def broken(:\n", "Oops.", [])):
        data = client.post("/api/fix", json={"language": "python", "code": BUGGY}).json()
    assert data["validation"] == "invalid"


def test_generate_tests(client):
    cases = [TestCase(name="default", stdin="", expected_output="[80.0, 200.0, 60.0]\n")]
    with patch.object(ai, "tests", return_value=(cases, False)):
        data = client.post("/api/tests", json={"language": "python", "code": BUGGY, "fixed_code": FIXED}).json()
    assert data["ai_status"] == "success"
    assert data["reads_input"] is False
    assert data["tests"][0]["expected_output"].startswith("[80.0")


def test_complexity_has_python_metrics(client):
    report = Complexity(time="O(n)", space="O(n)", explanation="One pass over n prices.")
    with patch.object(ai, "complexity", return_value=report):
        data = client.post("/api/complexity", json={"language": "python", "code": FIXED}).json()
    assert data["complexity"]["time"] == "O(n)"
    assert data["metrics"][0]["name"] == "apply_discounts"
    assert data["maintainability"] is not None


def test_extract_json_shapes():
    assert ai._extract_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert ai._extract_json('Here: {"a": 2} done') == {"a": 2}
    assert ai._extract_json('[{"tests": [], "reads_input": false}]') == {"tests": [], "reads_input": False}
    assert ai._extract_json('[{"name": "t1"}, {"name": "t2"}]') == {"_list": [{"name": "t1"}, {"name": "t2"}]}
    with pytest.raises(ai.AIError):
        ai._extract_json("no json here")


# ---------------------------------------------------------------- running code (local)

def test_run_python_locally(client):
    data = client.post("/api/run", json={"language": "python", "code": FIXED}).json()
    assert data["status"] == "success"
    assert data["runner"] == "local"
    assert data["stdout"].strip() == "[80.0, 200.0, 60.0]"


def test_run_python_runtime_error_and_stdin(client):
    data = client.post("/api/run", json={"language": "python", "code": BUGGY}).json()
    assert data["status"] == "runtime_error"
    assert "IndexError" in data["stderr"]
    assert 'File "main.py"' in data["stderr"] and "codemind_run_" not in data["stderr"]

    code = "name = input()\nprint('Hello, ' + name + ' ✓')\n"
    data = client.post("/api/run", json={"language": "python", "code": code, "stdin": "Asha\n"}).json()
    assert data["stdout"].strip() == "Hello, Asha ✓"


def test_run_timeout(client):
    with patch.dict(os.environ, {"RUN_TIMEOUT_SECONDS": "1"}):
        data = client.post("/api/run", json={"language": "python", "code": "while True:\n    pass\n"}).json()
    assert data["status"] == "timeout"


def test_run_tests_compares_output(client):
    tests = [
        {"name": "ok", "stdin": "2 3\n", "expected_output": "5\n\n"},
        {"name": "trailing spaces ignored", "stdin": "1 1\n", "expected_output": "2   "},
        {"name": "wrong", "stdin": "2 2\n", "expected_output": "5"},
    ]
    code = "a, b = map(int, input().split())\nprint(a + b)\n"
    data = client.post("/api/run-tests", json={"language": "python", "code": code, "tests": tests}).json()
    assert data["total"] == 3 and data["passed"] == 2
    assert [r["passed"] for r in data["results"]] == [True, True, False]


@pytest.mark.skipif(not gcc_available(), reason="gcc not installed")
def test_run_c_locally(client):
    code = '#include <stdio.h>\nint main(void){int a,b;scanf("%d %d",&a,&b);printf("%d\\n",a*b);return 0;}\n'
    data = client.post("/api/run", json={"language": "c", "code": code, "stdin": "6 7"}).json()
    assert data["status"] == "success" and data["stdout"].strip() == "42"
    bad = client.post("/api/run", json={"language": "c", "code": "int main(void){return 0}"}).json()
    assert bad["status"] == "compile_error"


@pytest.mark.skipif(not java_available(), reason="JDK not installed")
def test_run_java_locally(client):
    code = "import java.util.*;\npublic class Greeter {\n  public static void main(String[] a) {\n" \
           "    Scanner s = new Scanner(System.in);\n    System.out.println(\"Hi \" + s.nextLine());\n  }\n}\n"
    data = client.post("/api/run", json={"language": "java", "code": code, "stdin": "Ravi\n"}).json()
    assert data["status"] == "success" and data["stdout"].strip() == "Hi Ravi"


# ---------------------------------------------------------------- hosted mode & Judge0

def test_java_main_wrapper():
    code = "public class Greeter {\n  public static void main(String[] a) { System.out.println(1); }\n}\n"
    assert java_main_class(code) == "Greeter"
    wrapped = java_for_main_file(code)
    assert "public class Greeter" not in wrapped
    assert "class Main" in wrapped and "Greeter.main(args);" in wrapped
    already = "public class Main { public static void main(String[] a) {} }"
    assert java_for_main_file(already) == already


def test_hosted_without_judge0_is_unavailable(client):
    with patch.dict(os.environ, {"VERCEL": "1"}):
        data = client.post("/api/run", json={"language": "python", "code": "print(1)"}).json()
        health = client.get("/api/health").json()
    assert data["status"] == "unavailable" and data["runner"] == "none"
    assert "JUDGE0_API_KEY" in data["message"]
    assert health["hosted"] is True and health["runners"]["c"] == "none"


class _FakeResponse:
    def __init__(self, status_code: int, payload: dict):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        return self._payload


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode()


def test_hosted_uses_judge0(client):
    payload = {"status": {"id": 3, "description": "Accepted"}, "stdout": _b64("42\n"), "time": "0.01"}
    with patch.dict(os.environ, {"VERCEL": "1", "JUDGE0_API_KEY": "test-key"}), patch.object(
        runner.httpx, "post", return_value=_FakeResponse(200, payload)
    ) as post:
        data = client.post("/api/run", json={"language": "c", "code": "int main(void){return 0;}"}).json()
    assert data["status"] == "success" and data["runner"] == "judge0" and data["stdout"] == "42\n"
    sent = post.call_args.kwargs
    assert sent["json"]["language_id"] == 50
    assert sent["headers"]["X-RapidAPI-Key"] == "test-key"


@pytest.mark.parametrize(
    ("status_id", "http_code", "expected"),
    [(6, 200, "compile_error"), (5, 200, "timeout"), (11, 200, "runtime_error"), (3, 429, "error")],
)
def test_judge0_status_mapping(status_id, http_code, expected):
    payload = {"status": {"id": status_id, "description": "x"}, "compile_output": _b64("err")}
    with patch.dict(os.environ, {"JUDGE0_API_KEY": "k"}), patch.object(
        runner.httpx, "post", return_value=_FakeResponse(http_code, payload)
    ):
        assert runner.run_judge0("c", "int main(void){}").status == expected


def test_local_runner_off_switch(client):
    with patch.dict(os.environ, {"LOCAL_RUNNER": "off"}):
        data = client.post("/api/run", json={"language": "python", "code": "print(1)"}).json()
    assert data["status"] == "unavailable"


# ---------------------------------------------------------------- chat

def _chat(client, **extra):
    body = {"language": "python", "code": BUGGY, "messages": [{"role": "user", "content": "Why does it crash?"}]}
    body.update(extra)
    return client.post("/api/chat", json=body)


def test_chat_unconfigured(client):
    data = _chat(client).json()
    assert data["ai_status"] == "unconfigured" and data["reply"] == ""


def test_chat_validation(client):
    bad = {"messages": [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}]}
    assert _chat(client, **bad).status_code == 422  # last message must be the user's
    assert _chat(client, messages=[]).status_code == 422
    assert _chat(client, code="").status_code == 200  # an empty editor is allowed


def test_chat_sends_code_history_and_learning_rules(client):
    captured = {}

    def fake(contents, *, system, **_):
        captured.update(contents=contents, system=system)
        return "Look at line 3."

    history = [
        {"role": "user", "content": "hi"},
        {"role": "assistant", "content": "Hello!"},
        {"role": "user", "content": "Why does it crash?"},
    ]
    with patch.object(ai, "is_configured", return_value=True), patch.object(ai, "generate_text", side_effect=fake):
        data = _chat(client, messages=history, learning=True, analysis_summary="Off-by-one").json()
    assert data == {"reply": "Look at line 3.", "ai_status": "success", "ai_message": None}
    assert [c["role"] for c in captured["contents"]] == ["user", "model", "user"]
    assert "range(len(prices) + 1)" in captured["system"]  # current code is included
    assert "LEARNING MODE IS ON" in captured["system"] and "Off-by-one" in captured["system"]

    with patch.object(ai, "generate_text", side_effect=fake):
        _chat(client, learning=False)
    assert "LEARNING MODE IS ON" not in captured["system"]


def test_chat_ai_error(client):
    with patch.object(ai, "generate_text", side_effect=ai.AIError("Gemini's rate limit was reached.")):
        data = _chat(client).json()
    assert data["ai_status"] == "error" and "rate limit" in data["ai_message"]


# ---------------------------------------------------------------- Gemini errors and fallback

QUOTA_DAY = Exception("429 RESOURCE_EXHAUSTED. {'quotaId': 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', 'retryDelay': '120s'}")
QUOTA_MIN = Exception("429 RESOURCE_EXHAUSTED. {'quotaId': 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier'}")
BUSY = Exception("503 UNAVAILABLE. This model is currently experiencing high demand.")


def test_error_classification_and_priority():
    assert ai._kind(QUOTA_DAY) == "daily_quota"
    assert ai._kind(QUOTA_MIN) == "rate_limit"
    assert ai._kind(BUSY) == "busy"
    assert ai._retry_seconds(QUOTA_DAY) == 120
    # Flash out of daily quota, Lite busy: tell the user about the quota, not "unavailable".
    assert "quota" in ai._best_message([QUOTA_DAY, BUSY])
    assert "busy" in ai._best_message([BUSY])


class _FakeModels:
    def __init__(self, script):
        self.script, self.calls = script, []

    def generate_content(self, *, model, contents, config):
        self.calls.append(model)
        outcome = self.script[model].pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return type("R", (), {"text": outcome})()


def _fake_client(script):
    models = _FakeModels(script)
    return models, type("C", (), {"__init__": lambda self, **_: None, "models": models})


def test_busy_retry_then_fallback_and_quota_skip(monkeypatch):
    import google.genai

    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    monkeypatch.setattr(ai.time, "sleep", lambda _s: None)
    ai._exhausted_until.clear()

    # Lite busy twice -> fall back to Flash, which answers.
    models, client = _fake_client({"gemini-3.5-flash-lite": [BUSY, BUSY], "gemini-3.5-flash": ['{"ok": 1}']})
    monkeypatch.setattr(google.genai, "Client", client)
    assert ai.generate_json("x") == {"ok": 1}
    assert models.calls == ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-3.5-flash"]

    # Lite out of daily quota -> remembered and skipped on the next request.
    models, client = _fake_client({"gemini-3.5-flash-lite": [QUOTA_DAY], "gemini-3.5-flash": ['{"a": 1}', '{"b": 2}']})
    monkeypatch.setattr(google.genai, "Client", client)
    assert ai.generate_json("x") == {"a": 1}
    assert ai.generate_json("x") == {"b": 2}
    assert models.calls == ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.5-flash"]

    # Everything failing -> the most useful message.
    ai._exhausted_until.clear()
    models, client = _fake_client({"gemini-3.5-flash-lite": [BUSY, BUSY], "gemini-3.5-flash": [QUOTA_DAY]})
    monkeypatch.setattr(google.genai, "Client", client)
    with pytest.raises(ai.AIError, match="quota"):
        ai.generate_json("x")
    ai._exhausted_until.clear()


# ---------------------------------------------------------------- GitHub

import httpx  # noqa: E402

from app.services import github  # noqa: E402

PUBLISH = {
    "code": "one-time-code",
    "redirect_uri": "https://codemind.example/github/callback",
    "repo_name": "average scores!",
    "description": "Saved from CodeMind AI",
    "private": False,
    "files": [{"path": "main.py", "content": "print('hi')\n"}, {"path": "README.md", "content": "# Hi\n"}],
}


def _fake_github(monkeypatch, *, taken=0, token_error=None, upload_status=201):
    """Install a fake GitHub. `taken` = how many name attempts already exist."""
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, request.headers.get("authorization")))
        if request.url.path == "/login/oauth/access_token":
            if token_error:
                return httpx.Response(200, json={"error": token_error})
            return httpx.Response(200, json={"access_token": "gho_secret_token", "scope": "public_repo"})
        if request.url.path == "/user/repos":
            import json as _json

            name = _json.loads(request.content)["name"]
            if len([c for c in calls if c[1] == "/user/repos"]) <= taken:
                return httpx.Response(422, json={"errors": [{"message": "name already exists on this account"}]})
            return httpx.Response(201, json={"name": name, "owner": {"login": "student"}, "private": False,
                                             "html_url": f"https://github.com/student/{name}"})
        if "/contents/" in request.url.path:
            return httpx.Response(upload_status, json={})
        return httpx.Response(404)

    monkeypatch.setenv("GITHUB_CLIENT_ID", "client-id")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "client-secret")
    monkeypatch.setattr(github, "_client", lambda: httpx.Client(transport=httpx.MockTransport(handler), headers=github.HEADERS))
    return calls


def test_github_not_configured(client):
    response = client.post("/api/github/publish", json=PUBLISH)
    assert response.status_code == 400 and "isn't set up" in response.json()["detail"]
    health = client.get("/api/health").json()
    assert health["github"] == {"configured": False, "client_id": None}


def test_github_publish_creates_repo_and_uploads(client, monkeypatch):
    calls = _fake_github(monkeypatch)
    response = client.post("/api/github/publish", json=PUBLISH)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data == {"url": "https://github.com/student/average-scores", "owner": "student",
                    "name": "average-scores", "private": False, "files": ["main.py", "README.md"]}
    assert [c[1] for c in calls] == ["/login/oauth/access_token", "/user/repos",
                                     "/repos/student/average-scores/contents/main.py",
                                     "/repos/student/average-scores/contents/README.md"]
    assert all(c[2] == "Bearer gho_secret_token" for c in calls[1:])
    assert "gho_secret_token" not in response.text  # the token never goes back to the browser
    assert client.get("/api/health").json()["github"] == {"configured": True, "client_id": "client-id"}


def test_github_name_taken_gets_suffix(client, monkeypatch):
    _fake_github(monkeypatch, taken=2)
    data = client.post("/api/github/publish", json=PUBLISH).json()
    assert data["name"] == "average-scores-3"


def test_github_errors(client, monkeypatch):
    _fake_github(monkeypatch, token_error="bad_verification_code")
    r = client.post("/api/github/publish", json=PUBLISH)
    assert r.status_code == 400 and "expired" in r.json()["detail"]

    _fake_github(monkeypatch, upload_status=409)
    r = client.post("/api/github/publish", json=PUBLISH)
    assert r.status_code == 400 and "uploading main.py failed" in r.json()["detail"]

    _fake_github(monkeypatch, taken=10)
    r = client.post("/api/github/publish", json=PUBLISH)
    assert r.status_code == 400 and "choose another name" in r.json()["detail"]


def test_github_validation(client):
    bad_path = {**PUBLISH, "files": [{"path": "../evil.py", "content": "x"}]}
    assert client.post("/api/github/publish", json=bad_path).status_code == 422
    bad_git = {**PUBLISH, "files": [{"path": ".git/config", "content": "x"}]}
    assert client.post("/api/github/publish", json=bad_git).status_code == 422
    bad_redirect = {**PUBLISH, "redirect_uri": "https://evil.example/steal"}
    assert client.post("/api/github/publish", json=bad_redirect).status_code == 422
    assert client.post("/api/github/publish", json={**PUBLISH, "files": []}).status_code == 422
    assert github.clean_repo_name("  My Cool Project!! ") == "My-Cool-Project"
    assert github.clean_repo_name("???") == "codemind-project"
