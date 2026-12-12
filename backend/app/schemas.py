"""Request and response models for the CodeMind AI API."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from .config import settings

Language = Literal["python", "java", "c"]
Severity = Literal["error", "warning", "info"]


class CodeRequest(BaseModel):
    language: Language
    code: str = Field(min_length=1)

    @field_validator("code")
    @classmethod
    def _limit_size(cls, value: str) -> str:
        if len(value.encode("utf-8")) > settings.max_code_bytes:
            raise ValueError(f"Code is larger than the {settings.max_code_bytes // 1024} KB limit.")
        if not value.strip():
            raise ValueError("Code is empty.")
        return value


# ---------- Analysis ----------

class Diagnostic(BaseModel):
    line: int = 1
    column: int = 1
    severity: Severity = "warning"
    message: str
    source: str  # e.g. "python", "pyflakes", "javac", "gcc", "ai"


class Issue(BaseModel):
    """A problem explained for humans (AI-written when available, else from a tool)."""

    line: Optional[int] = None
    severity: Severity = "warning"
    category: str = "General"
    title: str
    explanation: str


class AnalyzeResponse(BaseModel):
    language: Language
    status: Literal["clean", "issues_found"]
    summary: str
    diagnostics: list[Diagnostic]
    issues: list[Issue]
    tools_used: list[str]
    compiler_checked: bool
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None


# ---------- Learning mode: hints ----------

class Hint(BaseModel):
    level: int
    title: str
    text: str


class HintsRequest(CodeRequest):
    diagnostics: list[Diagnostic] = Field(default_factory=list)


class HintsResponse(BaseModel):
    hints: list[Hint]
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None


# ---------- Fix ----------

class FixRequest(CodeRequest):
    diagnostics: list[Diagnostic] = Field(default_factory=list)


class FixResponse(BaseModel):
    fixed_code: Optional[str]
    summary: str
    changes: list[str]
    validation: Literal["valid", "invalid", "not_checked"]
    validation_message: str
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None


# ---------- Tests ----------

class TestCase(BaseModel):
    __test__ = False  # not a pytest test class
    name: str
    stdin: str = ""
    expected_output: str
    explanation: str = ""


class TestsRequest(CodeRequest):
    __test__ = False  # not a pytest test class
    fixed_code: Optional[str] = None


class TestsResponse(BaseModel):
    __test__ = False  # not a pytest test class
    tests: list[TestCase]
    reads_input: bool
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None


# ---------- Complexity ----------

class FunctionMetric(BaseModel):
    name: str
    line: int
    cyclomatic: int
    rank: str


class Complexity(BaseModel):
    time: str
    space: str
    explanation: str
    bottlenecks: list[str] = Field(default_factory=list)
    improved_code: Optional[str] = None
    improved_time: Optional[str] = None
    improved_space: Optional[str] = None
    improvement_notes: Optional[str] = None


class ComplexityResponse(BaseModel):
    complexity: Optional[Complexity]
    metrics: list[FunctionMetric]
    maintainability: Optional[float] = None
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None


# ---------- Running code ----------

RunStatus = Literal[
    "success", "compile_error", "runtime_error", "timeout", "unavailable", "error"
]


class RunRequest(CodeRequest):
    stdin: str = ""


class RunResult(BaseModel):
    status: RunStatus
    stdout: str = ""
    stderr: str = ""
    compile_output: str = ""
    exit_code: Optional[int] = None
    time_ms: Optional[float] = None
    runner: Literal["local", "judge0", "none"]
    message: Optional[str] = None


class RunTestsRequest(CodeRequest):
    tests: list[TestCase] = Field(min_length=1, max_length=settings.max_tests)


class TestResult(BaseModel):
    __test__ = False  # not a pytest test class
    name: str
    passed: bool
    expected_output: str
    actual_output: str
    status: RunStatus
    message: Optional[str] = None


class RunTestsResponse(BaseModel):
    passed: int
    total: int
    results: list[TestResult]
    runner: Literal["local", "judge0", "none"]


# ---------- Chat ----------

class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(BaseModel):
    language: Language
    code: str = ""
    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    learning: bool = False
    analysis_summary: Optional[str] = Field(default=None, max_length=2000)

    @field_validator("code")
    @classmethod
    def _limit_size(cls, value: str) -> str:
        if len(value.encode("utf-8")) > settings.max_code_bytes:
            raise ValueError(f"Code is larger than the {settings.max_code_bytes // 1024} KB limit.")
        return value

    @field_validator("messages")
    @classmethod
    def _ends_with_user(cls, value: list[ChatMessage]) -> list[ChatMessage]:
        if value[-1].role != "user":
            raise ValueError("The last message must be from the user.")
        return value


class ChatResponse(BaseModel):
    reply: str
    ai_status: Literal["success", "unconfigured", "error"]
    ai_message: Optional[str] = None



# ---------- GitHub ----------

class RepoFile(BaseModel):
    path: str = Field(min_length=1, max_length=120, pattern=r"^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$")
    content: str = Field(max_length=200_000)

    @field_validator("path")
    @classmethod
    def _no_dot_dirs(cls, value: str) -> str:
        if any(part in {".", ".."} for part in value.split("/")) or value.startswith(".git/"):
            raise ValueError("Invalid file path.")
        return value


class GitHubPublishRequest(BaseModel):
    code: str = Field(min_length=1, max_length=200)  # one-time code from GitHub's sign-in
    redirect_uri: str = Field(pattern=r"^https?://[^/]+/github/callback$")
    repo_name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=300)
    private: bool = False
    files: list[RepoFile] = Field(min_length=1, max_length=10)


class GitHubPublishResponse(BaseModel):
    url: str
    owner: str
    name: str
    private: bool
    files: list[str]
