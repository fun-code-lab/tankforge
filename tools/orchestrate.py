#!/usr/bin/env python3
"""
orchestrate.py - Run the subtasks of an agentic-app-spec plan unattended.

Reads docs/specs/PLAN.md (model matrix + subtask YAML blocks) and
docs/specs/PROGRESS.md (status table), then, one subtask at a time:

  1. picks the next TODO/IN_PROGRESS subtask whose dependencies are all DONE,
  2. launches an agent CLI (Claude Code, Codex or Gemini CLI) with the model
     of the subtask's tier and its effort; when a provider reaches its usage
     limit, the next provider in the list continues the same subtask,
  3. verifies the result independently: full unit suite, status DONE, no test
     removed or disabled, no protected file changed,
  4. retries with the failure output, or marks the subtask BLOCKED,
  5. optionally has another provider review the subtask,
  6. runs the phase gate when a phase completes and the final regression gate
     when the whole plan is DONE.

Standard library only (uses PyYAML if installed). Python 3.9+.
See usage_orchestrate.md for the full guide.

Usage examples:
  python tools/orchestrate.py --provider claude,codex,gemini
  python tools/orchestrate.py --provider codex --phase P1
  python tools/orchestrate.py --provider gemini --only P2.S3
  python tools/orchestrate.py --dry-run
  python tools/orchestrate.py --status

Exit codes:
  0  all selected subtasks DONE
  1  configuration or plan error, CLI not found, or another run holds the lock
  2  finished with BLOCKED or unreachable subtasks
  3  stop file, every provider out of quota, a gate kept failing, or a git commit failed

Git: by default the orchestrator itself commits each verified subtask (agents never
touch git, and their sandbox may forbid writing to .git). --no-commit disables it,
--allow-dirty starts on a dirty tree, --co-authored-by "Name <email>" adds a trailer
(none by default).
"""

from __future__ import annotations

import argparse
import copy
import datetime as _dt
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

# --------------------------------------------------------------------------
# Default configuration (override in orchestrator.json at the project root)
# --------------------------------------------------------------------------

DEFAULT_TEST_FILE_PATTERN = (
    r"(?:\.(?:test|spec)\.[cm]?[jt]sx?"   # app.test.ts, form.spec.js
    r"|(?:Test|Tests|IT|Spec)\.(?:java|kt)"  # OrderServiceTest.java, ApiIT.kt
    r"|^test_\w*\.py|_test\.py)$"          # test_orders.py, orders_test.py
)

DEFAULT_CONFIG = {
    "plan": "docs/specs/PLAN.md",
    "progress": "docs/specs/PROGRESS.md",
    "stop_file": "docs/specs/STOP.md",
    "log_dir": ".orchestrator/logs",
    # Shell command(s) running the FULL unit test suite of the whole project.
    # String or list of strings; all must exit 0. Null disables verification.
    "unit_test_command": None,
    # Shell command(s) for phase-level tests: integration/E2E of every phase so
    # far plus the regression suite. Run when a phase completes. Null to skip.
    "phase_test_command": None,
    # Shell command(s) for the final global regression run, when every subtask
    # of the plan is DONE (e.g. clean build + all test levels). Null to skip.
    "final_test_command": None,
    "max_attempts": 3,
    "timeout_minutes": 60,
    "test_timeout_minutes": 30,
    "default_provider": "claude",
    # Providers to use in order. When one reaches its usage limit the run
    # continues with the next one. Empty: only default_provider (or --provider).
    "provider_order": [],
    # Cross-provider review: after a subtask is verified, another provider
    # reviews it. Applies to subtasks whose tier is listed, or that set
    # "review: true" in PLAN.md ("review: false" opts out).
    "review": {
        "tiers": [],
        "dir": "docs/specs/reviews",
    },
    # Git commits made by the orchestrator process itself (never by the agents,
    # whose sandbox may forbid writing to .git). Off with "commit": false or --no-commit.
    "git": {
        "commit": True,
        # Create a repository (plus an initial commit) when the root is not in one.
        "init_if_missing": True,
        # Commit the partial work of BLOCKED subtasks as "wip(...)" to keep the tree clean.
        "commit_blocked": True,
        # Value of an optional "Co-Authored-By" trailer, e.g. "Name <email>". null = none.
        "co_authored_by": None,
    },
    # Directories never scanned (test integrity, changed-file detection).
    "exclude_dirs": ["node_modules", "dist", "build", "target", "out", "bin", "obj",
                     ".git", ".svn", ".orchestrator", ".angular", ".gradle", ".idea",
                     ".vscode", ".venv", "venv", "__pycache__", ".pytest_cache",
                     "test-results", "playwright-report", "coverage"],
    # Fail verification when a run removes test declarations or adds
    # skip/disable/focus markers in test files (compared to before the run).
    "test_integrity": {
        "enabled": True,
        "file_pattern": None,  # None: DEFAULT_TEST_FILE_PATTERN (JS/TS, Java, Kotlin, Python)
    },
    # Files an agent must not change (a directory covers all files under it).
    # SPEC.md and PLAN.md are left out on purpose: the spec and the plan may
    # legitimately evolve during the project.
    "protected_paths": ["AGENTS.md", "CLAUDE.md", "GEMINI.md", "orchestrator.json", "tools"],
    # Files an agent may only append to.
    "append_only_paths": ["docs/specs/DECISIONS.md"],
    # Upper bound for the failure output passed to a retry. Keeps the prompt
    # well under the ~32 KB command-line limit on Windows.
    "max_retry_context_chars": 8000,
    # Command templates. Placeholders: {prompt} {model}; the element
    # "{effort_args}" expands to the list in effort_args[<effort>].
    # "stdin_prompt": true sends the prompt on stdin instead of {prompt}.
    "providers": {
        "claude": {
            # `claude -p` with no prompt argument reads the prompt from stdin.
            "stdin_prompt": True,
            "command": [
                "claude", "-p",
                "--model", "{model}",
                "{effort_args}",
                "--permission-mode", "acceptEdits",
                "--allowedTools", "Bash,Read,Edit,Write,Glob,Grep",
            ],
            "effort_args": {
                "low": ["--effort", "low"],
                "medium": ["--effort", "medium"],
                "high": ["--effort", "high"],
                "max": ["--effort", "max"],
            },
            # Regexes searched in the tail of a failed run's output.
            "usage_limit_patterns": [
                r"(?i)usage limit reached",
                r"(?i)you(?:'|’)ve hit your (?:usage |weekly |session )?limit",
                r"(?i)\b(?:5-hour|weekly|session) limit reached",
                r"(?i)credit balance is too low",
            ],
        },
        "codex": {
            # `codex exec -` reads the whole prompt from stdin.
            "stdin_prompt": True,
            "command": [
                "codex", "exec",
                "--model", "{model}",
                "{effort_args}",
                "--sandbox", "workspace-write",
                "-c", "sandbox_workspace_write.network_access=true",
                "-",
            ],
            "effort_args": {
                "low": ["-c", "model_reasoning_effort=low"],
                "medium": ["-c", "model_reasoning_effort=medium"],
                "high": ["-c", "model_reasoning_effort=high"],
                # Use "xhigh" here if your Codex model supports it.
                "max": ["-c", "model_reasoning_effort=high"],
            },
            "usage_limit_patterns": [
                r"(?m)^ERROR: You(?:'|’)ve hit your usage limit\b",
                r"(?i)\busage_limit_reached\b",
            ],
        },
        "gemini": {
            # Gemini appends stdin to the -p text, so -p carries only a fixed,
            # single-line pointer and the real prompt arrives on stdin.
            # --skip-trust: in a folder that was never trusted interactively, Gemini
            # otherwise ignores yolo and exits with code 55.
            "stdin_prompt": True,
            "command": [
                "gemini", "--skip-trust",
                "-p", "Follow the task instructions provided on standard input.",
                "--model", "{model}",
                "{effort_args}",
                "--approval-mode", "yolo",
            ],
            # Gemini CLI sets thinking through its settings, not per run.
            "effort_args": {"low": [], "medium": [], "high": [], "max": []},
            "usage_limit_patterns": [
                r"\bRESOURCE_EXHAUSTED\b",
                r"(?i)quota exceeded",
                r"(?i)usage limit reached",
            ],
        },
    },
}

PROVIDER_KEYS = {
    "claude": ("claude-code", "claude", "claude_code"),
    "codex": ("codex", "openai-codex"),
    "gemini": ("gemini", "gemini-cli", "gemini_cli"),
}

STATUSES = ("TODO", "IN_PROGRESS", "VERIFY_E2E", "DONE", "BLOCKED")
TIER_RANK = {"T1": 1, "T2": 2, "T3": 3}


class PlanError(Exception):
    pass


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def log(msg: str) -> None:
    ts = _dt.datetime.now().strftime("%H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def deep_merge(base: dict, override: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in override.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def tail(text: str, lines: int = 80) -> str:
    parts = text.splitlines()
    return "\n".join(parts[-lines:])


def clip(text: str, limit: int) -> str:
    """Shorten text to about limit chars, keeping the start and (mostly) the end."""
    if limit <= 0 or len(text) <= limit:
        return text
    head = limit // 4
    tail_len = limit - head
    return text[:head] + f"\n...[{len(text) - limit} chars omitted]...\n" + text[-tail_len:]


class GitError(Exception):
    pass


def _git(cwd: Path, *args: str, input: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", input=input)


class GitCommitter:
    """Commits verified work from the orchestrator process (outside any agent sandbox).

    Stages only files under the project root (`git add -A -- .`, honouring .gitignore)
    and never the run directory (`.orchestrator/`). Hooks are never skipped, and nothing
    is ever pushed, amended or reset.
    """

    def __init__(self, root: Path, cfg: dict, enabled: bool = True, allow_dirty: bool = False,
                 co_authored_by: str | None = None):
        gcfg = cfg.get("git") or {}
        self.root = root
        self.enabled = enabled and bool(gcfg.get("commit", True))
        self.init_if_missing = bool(gcfg.get("init_if_missing", True))
        self.commit_blocked = bool(gcfg.get("commit_blocked", True))
        self.allow_dirty = allow_dirty
        self.co_authored_by = co_authored_by or gcfg.get("co_authored_by") or None
        # Top-level run directory (".orchestrator"): logs, lock, caches.
        parts = Path(cfg.get("log_dir") or ".orchestrator/logs").parts
        self.run_dir = parts[0] if parts else ".orchestrator"

    def _dirty(self) -> bool:
        p = _git(self.root, "status", "--porcelain", "--", ".", f":(exclude){self.run_dir}")
        if p.returncode != 0:
            raise GitError("git status failed: " + tail(p.stdout + p.stderr, 10))
        return bool(p.stdout.strip())

    def prepare(self, resuming: bool = False) -> None:
        """Check the repository before any agent runs. Raises GitError to abort the run.

        resuming: a subtask is IN_PROGRESS/VERIFY_E2E, so uncommitted partial work is expected.
        """
        if not self.enabled:
            return
        if shutil.which("git") is None:
            log("warning: git not found in PATH; the orchestrator will not commit")
            self.enabled = False
            return
        fresh = False
        inside = _git(self.root, "rev-parse", "--is-inside-work-tree")
        if inside.returncode != 0 or inside.stdout.strip() != "true":
            if not self.init_if_missing:
                log("warning: not a git repository and git.init_if_missing is false; not committing")
                self.enabled = False
                return
            p = _git(self.root, "init")
            if p.returncode != 0:
                raise GitError("git init failed: " + tail(p.stdout + p.stderr, 10))
            log("git: initialised a new repository")
            fresh = True
        for key in ("user.name", "user.email"):
            if not _git(self.root, "config", key).stdout.strip():
                raise GitError(f'git {key} is not configured. Run: git config {key} "..." '
                               "(or run with --no-commit)")
        if fresh:
            self.commit("chore: initial import of specification and orchestrator")
        elif self._dirty():
            if resuming:
                log("git: uncommitted partial work found (a subtask is in progress); continuing")
            elif not self.allow_dirty:
                raise GitError("the working tree has uncommitted changes that would be swept into "
                               "the first subtask commit. Commit or stash them, or run with "
                               "--allow-dirty (or --no-commit)")

    def commit(self, subject: str, body: list[str] | None = None) -> str | None:
        """Stage and commit everything under the root. Returns the short hash, or None when
        commits are disabled or there is nothing to commit."""
        if not self.enabled:
            return None
        if not self._dirty():
            log("git: nothing to commit")
            return None
        p = _git(self.root, "add", "-A", "--", ".")
        if p.returncode != 0:
            raise GitError("git add failed: " + tail(p.stdout + p.stderr, 10))
        _git(self.root, "reset", "-q", "--", self.run_dir)  # index only: never commit run files
        lines = [subject]
        if body:
            lines += ["", *body]
        if self.co_authored_by:
            lines += ["", f"Co-Authored-By: {self.co_authored_by}"]
        p = _git(self.root, "commit", "-F", "-", input="\n".join(lines) + "\n")
        if p.returncode != 0:
            raise GitError("git commit failed (hooks are never skipped):\n"
                           + tail(p.stdout + p.stderr, 30))
        h = _git(self.root, "rev-parse", "--short", "HEAD").stdout.strip()
        log(f"git: committed {h} {subject}")
        return h


def _strip_comment(value: str) -> str:
    # Remove " # comment" outside quotes.
    in_s = in_d = False
    for i, ch in enumerate(value):
        if ch == "'" and not in_d:
            in_s = not in_s
        elif ch == '"' and not in_s:
            in_d = not in_d
        elif ch == "#" and not in_s and not in_d and (i == 0 or value[i - 1].isspace()):
            return value[:i].rstrip()
    return value.strip()


def _scalar(value: str):
    value = value.strip()
    if value.startswith("[") and value.endswith("]"):
        inner = value[1:-1].strip()
        if not inner:
            return []
        return [_scalar(x) for x in inner.split(",")]
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        return value[1:-1]
    if value in ("null", "~", ""):
        return None
    return value


def parse_simple_yaml(text: str) -> dict:
    """Parse a plan YAML block (PyYAML if present, else the built-in subset)."""
    try:
        import yaml  # type: ignore
        data = yaml.safe_load(text)
        if isinstance(data, dict):
            return data
    except ImportError:
        pass
    except Exception as exc:  # malformed: fall back to the simple parser
        log(f"warning: PyYAML could not parse a block ({exc}); using simple parser")
    return _parse_simple(text)


_KEY_RE = re.compile(r"""^('[^']*'|"[^"]*"|[^'"\s\-\[{][^:]*?|-[^\s:][^:]*?)\s*:(?:\s+(.*)|$)""")


def _split_key(line: str):
    m = _KEY_RE.match(line)
    if not m:
        return None
    key = m.group(1).strip()
    if len(key) >= 2 and key[0] == key[-1] and key[0] in "'\"":
        key = key[1:-1]
    return key, (m.group(2) or "").strip()


def _is_item(line: str) -> bool:
    return line == "-" or line.startswith("- ")


def _parse_simple(text: str) -> dict:
    """Built-in YAML subset used when PyYAML is not installed.

    Supports nested maps by indentation, block lists (``- a``) and inline
    lists (``[a, b]``) of scalars, quotes and comments: everything a plan
    block needs. Anything else raises PlanError instead of being misread.
    """
    lines: list[tuple[int, str]] = []
    for raw in text.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        lead = raw[: len(raw) - len(raw.lstrip())]
        if "\t" in lead:
            raise PlanError(f"tabs are not allowed for indentation: {raw.strip()!r}")
        line = _strip_comment(raw.strip())
        if line:
            lines.append((len(lead), line))
    if not lines:
        return {}
    value, pos = _parse_node(lines, 0, lines[0][0])
    if pos != len(lines):
        raise PlanError(f"unexpected indentation at: {lines[pos][1]!r}")
    if not isinstance(value, dict):
        raise PlanError("a plan block must be a map of 'key: value' entries")
    return value


def _parse_node(lines: list[tuple[int, str]], pos: int, indent: int):
    """Parse the list or map that starts at lines[pos] with this indent."""
    if _is_item(lines[pos][1]):
        items = []
        while pos < len(lines) and lines[pos][0] == indent and _is_item(lines[pos][1]):
            rest = lines[pos][1][1:].strip()
            if not rest or _split_key(rest):
                raise PlanError(f"only scalar list items are supported: {lines[pos][1]!r}")
            items.append(_scalar(rest))
            pos += 1
        if pos < len(lines) and lines[pos][0] > indent:
            raise PlanError(f"unexpected indentation at: {lines[pos][1]!r}")
        return items, pos
    result: dict = {}
    while pos < len(lines) and lines[pos][0] == indent:
        line = lines[pos][1]
        if _is_item(line):
            raise PlanError(f"a map mixes keys and list items at: {line!r}")
        kv = _split_key(line)
        if kv is None:
            raise PlanError(f"expected 'key: value' at: {line!r}")
        key, value = kv
        pos += 1
        if value != "":
            result[key] = _scalar(value)
            continue
        nxt = lines[pos] if pos < len(lines) else None
        if nxt and (nxt[0] > indent or (nxt[0] == indent and _is_item(nxt[1]))):
            result[key], pos = _parse_node(lines, pos, nxt[0])
        else:
            result[key] = None
    if pos < len(lines) and lines[pos][0] > indent:
        raise PlanError(f"unexpected indentation at: {lines[pos][1]!r}")
    return result, pos


def as_list(value) -> list:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    return [s.strip() for s in str(value).split(",") if s.strip()]


def as_bool(value):
    """True/False for YAML-ish booleans, None when absent or unrecognised."""
    if isinstance(value, bool):
        return value
    if value is None:
        return None
    v = str(value).strip().lower()
    if v in ("true", "yes", "on"):
        return True
    if v in ("false", "no", "off"):
        return False
    return None


# --------------------------------------------------------------------------
# Plan
# --------------------------------------------------------------------------

YAML_BLOCK_RE = re.compile(r"^```ya?ml[^\n]*\n(.*?)^```", re.M | re.S)
HEADING_RE = re.compile(r"^#{2,6}\s+(.*)$", re.M)
EFFORTS = ("low", "medium", "high", "max")


def _models_map(value) -> dict[str, str]:
    if not isinstance(value, dict):
        return {}
    return {str(k).strip(): str(v).strip() for k, v in value.items() if v}


class Subtask:
    def __init__(self, data: dict, title: str, order: int, matrix: dict | None = None):
        self.id = str(data["id"]).strip()
        self.title = title
        self.order = order
        self.depends_on = as_list(data.get("depends_on"))
        self.requirements = as_list(data.get("requirements"))
        self.tier = str(data.get("tier") or "T2").strip()
        self.effort = str(data.get("effort") or "medium").strip().lower()
        # Optional per-subtask override of the model matrix.
        self.models = _models_map(data.get("models"))
        self.tier_models = _models_map((matrix or {}).get(self.tier))
        # None = follow the configured review policy; True/False = force.
        self.review = as_bool(data.get("review"))
        m = re.match(r"^(P\d+)", self.id)
        self.phase = m.group(1) if m else self.id.split(".")[0]

    def model_for(self, provider: str) -> str | None:
        """Model for a provider: the subtask override, else its tier in the matrix."""
        keys = PROVIDER_KEYS.get(provider, (provider,))
        for source in (self.models, self.tier_models):
            for key in keys:
                if source.get(key):
                    return source[key]
        return None


def load_plan(path: Path) -> list[Subtask]:
    """Read every subtask block of PLAN.md, resolving models via model_matrix."""
    if not path.exists():
        raise PlanError(f"plan not found: {path}")
    text = path.read_text(encoding="utf-8")
    headings = [(m.start(), m.group(1).strip()) for m in HEADING_RE.finditer(text)]
    blocks = [(m, parse_simple_yaml(m.group(1))) for m in YAML_BLOCK_RE.finditer(text)]
    matrices = [d["model_matrix"] for _, d in blocks
                if isinstance(d, dict) and isinstance(d.get("model_matrix"), dict)]
    if len(matrices) > 1:
        raise PlanError(f"more than one model_matrix block in {path}")
    matrix = matrices[0] if matrices else {}
    subtasks: list[Subtask] = []
    for order, (m, data) in enumerate(blocks):
        if not isinstance(data, dict) or "id" not in data:
            continue
        sid = str(data["id"]).strip()
        title = sid
        id_re = rf"(?<![\w.]){re.escape(sid)}(?![\w.])"
        for pos, h in reversed(headings):
            if pos < m.start():
                if re.search(id_re, h):
                    title = re.sub(rf"^.*?{id_re}\s*[—\-:]*\s*", "", h) or sid
                break
        subtasks.append(Subtask(data, title, order, matrix))
    if not subtasks:
        raise PlanError(f"no subtask YAML blocks with an 'id' found in {path}")
    return subtasks


def validate_plan(subtasks: list[Subtask], providers=None) -> list[str]:
    """Plan errors (empty list if valid) for the given provider(s)."""
    if isinstance(providers, str):
        providers = [providers]
    errors: list[str] = []
    ids = [s.id for s in subtasks]
    dupes = {i for i in ids if ids.count(i) > 1}
    if dupes:
        errors.append(f"duplicate subtask ids: {', '.join(sorted(dupes))}")
    known = set(ids)
    for s in subtasks:
        for d in s.depends_on:
            if d not in known:
                errors.append(f"{s.id}: unknown dependency {d}")
        if s.effort not in EFFORTS:
            errors.append(f"{s.id}: effort must be low|medium|high|max (got {s.effort})")
        for p in providers or []:
            if not s.model_for(p):
                errors.append(f"{s.id}: no model for provider '{p}' (tier {s.tier} is not in "
                              "model_matrix and there is no 'models' override)")
    # cycle detection
    graph = {s.id: s.depends_on for s in subtasks}
    state: dict[str, int] = {}

    def visit(n: str, stack: list[str]) -> None:
        if state.get(n) == 1:
            cyc = stack[stack.index(n):] + [n]
            errors.append("dependency cycle: " + " -> ".join(cyc))
            return
        if state.get(n) == 2:
            return
        state[n] = 1
        for d in graph.get(n, []):
            if d in graph:
                visit(d, stack + [n])
        state[n] = 2

    for n in graph:
        visit(n, [])
    return errors


# --------------------------------------------------------------------------
# Progress table
# --------------------------------------------------------------------------

def _split_row(line: str) -> list[str]:
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|"):
        s = s[:-1]
    return [c.strip() for c in s.split("|")]


def _find_subtask_table(lines: list[str]):
    """Return (id_col, status_col, notes_col, header_index) for the subtask table."""
    for i, line in enumerate(lines):
        if not line.strip().startswith("|"):
            continue
        cells = [c.lower() for c in _split_row(line)]
        if "id" in cells and "status" in cells:
            notes = cells.index("notes") if "notes" in cells else None
            return cells.index("id"), cells.index("status"), notes, i
    return None


def read_statuses(path: Path) -> dict[str, str]:
    if not path.exists():
        return {}
    lines = path.read_text(encoding="utf-8").splitlines()
    found = _find_subtask_table(lines)
    if not found:
        return {}
    id_col, st_col, _, hdr = found
    statuses: dict[str, str] = {}
    for line in lines[hdr + 2:]:
        if not line.strip().startswith("|"):
            break
        cells = _split_row(line)
        if len(cells) <= max(id_col, st_col):
            continue
        status = cells[st_col].upper().replace(" ", "_").strip("*` ")
        statuses[cells[id_col].strip("*` ")] = status
    return statuses


def _update_phase_row(lines: list[str], limit: int, phase: str, status: str,
                      done: int, total: int) -> bool:
    """Update status and done/total cells of the phase row, keeping other cells."""
    for i in range(limit):
        if not lines[i].strip().startswith("|"):
            continue
        cells = [c.lower() for c in _split_row(lines[i])]
        if "status" not in cells or not any(c.startswith("phase") for c in cells):
            continue
        st_col = cells.index("status")
        cnt_col = next((j for j, c in enumerate(cells) if "done" in c or "total" in c), None)
        for j in range(i + 2, limit):
            if not lines[j].strip().startswith("|"):
                break
            row = _split_row(lines[j])
            if row and re.match(rf"{re.escape(phase)}\b", row[0].strip("*` ")):
                if len(row) > st_col:
                    row[st_col] = status
                if cnt_col is not None and len(row) > cnt_col:
                    row[cnt_col] = f"{done}/{total}"
                lines[j] = "| " + " | ".join(row) + " |"
                return True
        return False
    return False


def write_status(path: Path, sid: str, status: str, note: str | None = None) -> bool:
    if not path.exists():
        return False
    text = path.read_text(encoding="utf-8")
    lines = text.splitlines()
    found = _find_subtask_table(lines)
    if not found:
        return False
    id_col, st_col, notes_col, hdr = found
    for i in range(hdr + 2, len(lines)):
        line = lines[i]
        if not line.strip().startswith("|"):
            break
        cells = _split_row(line)
        if len(cells) > id_col and cells[id_col].strip("*` ") == sid:
            cells[st_col] = status
            if note is not None and notes_col is not None and len(cells) > notes_col:
                cells[notes_col] = note.replace("|", "/")
            lines[i] = "| " + " | ".join(cells) + " |"
            phase = sid.split(".")[0]
            phase_statuses = []
            for item in lines[hdr + 2:]:
                if not item.lstrip().startswith("|"):
                    break
                row = _split_row(item)
                if len(row) > st_col and row[id_col].strip("*` ").startswith(phase + "."):
                    phase_statuses.append(row[st_col].strip("*` ").upper())
            if phase_statuses:
                done = phase_statuses.count("DONE")
                total = len(phase_statuses)
                phase_status = "DONE" if done == total else "IN_PROGRESS"
                _update_phase_row(lines, hdr, phase, phase_status, done, total)
            newline = "\n" if text.endswith("\n") else ""
            path.write_text("\n".join(lines) + newline, encoding="utf-8")
            return True
    return False


# --------------------------------------------------------------------------
# Running things
# --------------------------------------------------------------------------

def kill_tree(proc: subprocess.Popen) -> None:
    """Kill a process and all its descendants (node, vitest, browsers...)."""
    if os.name == "nt":
        # Killing only the direct child leaves grandchildren alive on Windows.
        subprocess.run(["taskkill", "/T", "/F", "/PID", str(proc.pid)],
                       capture_output=True, stdin=subprocess.DEVNULL)
    else:
        import signal
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
    try:
        proc.kill()
    except OSError:
        pass


def run_process(cmd, cwd: Path, timeout_s: int, shell: bool = False,
                input_text: str | None = None) -> tuple[int, str, bool]:
    """Run cmd capturing output. Returns (exit code, output, timed_out).

    input_text, if given, is written to stdin (then closed). On timeout the
    whole process tree is killed and the output produced so far is kept.
    Exit code 124 means timeout, 127 executable not found.
    """
    kwargs: dict = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    stdin = subprocess.DEVNULL if input_text is None else subprocess.PIPE
    try:
        proc = subprocess.Popen(cmd, shell=shell, cwd=cwd, stdin=stdin,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                text=True, encoding="utf-8", errors="replace", **kwargs)
    except FileNotFoundError:
        name = cmd if isinstance(cmd, str) else cmd[0]
        return 127, f"executable not found: {name}", False
    try:
        out, err = proc.communicate(input=input_text, timeout=timeout_s)
        return proc.returncode, (out or "") + (err or ""), False
    except subprocess.TimeoutExpired:
        kill_tree(proc)
        try:
            # A second communicate() returns everything captured so far.
            out, err = proc.communicate(timeout=30)
        except subprocess.TimeoutExpired:
            out, err = "", "(output lost: pipes still held after killing the process tree)"
        return 124, (out or "") + (err or "") + f"\nTIMEOUT after {timeout_s}s", True


def resolve_commands(value) -> list[str]:
    """Normalise a command setting: a string, a list, or a per-OS object
    {"windows": ..., "posix": ...} (each a string or a list)."""
    if isinstance(value, dict):
        value = value.get("windows" if os.name == "nt" else "posix")
    if not value:
        return []
    return [value] if isinstance(value, str) else [str(c) for c in value]


def run_shell(commands, cwd: Path, timeout_s: int) -> tuple[bool, str]:
    commands = resolve_commands(commands)
    if not commands:
        return True, "(no test command configured)"
    output = []
    for cmd in commands:
        output.append(f"$ {cmd}")
        rc, out, timed_out = run_process(cmd, cwd, timeout_s, shell=True)
        output.append(out)
        if timed_out:
            return False, "\n".join(output)
        if rc != 0:
            output.append(f"exit code {rc}")
            return False, "\n".join(output)
    return True, "\n".join(output)


def build_command(provider_cfg: dict, prompt: str, model: str, effort: str) -> list[str]:
    """Expand a provider's command template.

    With "stdin_prompt": true the template has no {prompt}: the prompt goes to
    stdin (see run_agent). Passing it as an argument is only safe for real
    executables: on Windows, npm launchers (codex.cmd, gemini.cmd) run through
    cmd.exe, which cuts a multi-line argument at the first line break and
    interprets & | > in it.
    """
    effort_args = provider_cfg.get("effort_args", {}).get(effort, [])
    cmd: list[str] = []
    for part in provider_cfg["command"]:
        if part == "{effort_args}":
            cmd.extend(effort_args)
        else:
            cmd.append(part.replace("{prompt}", prompt).replace("{model}", model or ""))
    exe = shutil.which(cmd[0])  # resolves .cmd/.exe on Windows
    if exe:
        cmd[0] = exe
    return cmd


def unsafe_prompt_arg(provider_cfg: dict, exe_path: str) -> bool:
    """True when a multi-line prompt would be passed as an argument to a
    Windows batch launcher, which silently truncates it."""
    uses_arg = any("{prompt}" in str(p) for p in provider_cfg.get("command", []))
    return (os.name == "nt" and uses_arg and not provider_cfg.get("stdin_prompt")
            and str(exe_path).lower().endswith((".cmd", ".bat")))


def run_agent(cmd: list[str], cwd: Path, timeout_s: int, log_file: Path,
              stdin_prompt: str | None = None) -> tuple[int, str]:
    log_file.parent.mkdir(parents=True, exist_ok=True)
    rc, out, _ = run_process(cmd, cwd, timeout_s, input_text=stdin_prompt)
    shown = [c if len(c) < 200 else c[:200] + "...(prompt truncated in log header)" for c in cmd]
    header = "COMMAND: " + json.dumps(shown) + f"\nEXIT: {rc}\n"
    if stdin_prompt is not None:
        header += "PROMPT (stdin):\n" + stdin_prompt + "\n"
    log_file.write_text(header + "\nOUTPUT:\n" + out, encoding="utf-8")
    return rc, out


def is_usage_limit(output: str, patterns) -> bool:
    """True if a failed run's output tail matches a provider quota message.

    Only the tail is searched: quota messages come last, and test output that
    happens to mention a quota earlier must not pause the run.
    """
    text = tail(output, 30)
    return any(re.search(p, text) for p in (patterns or []))


# --------------------------------------------------------------------------
# Test integrity
# --------------------------------------------------------------------------

# Per language: (declaration regex, skip/disable/focus marker regex).
_JS_DECL = re.compile(
    r"(?<![\w.$])(?:it|test)(?:\.(?:each|concurrent|sequential|fails))*\s*[(`]")
_JS_SKIP = re.compile(
    r"(?<![\w.$])(?:it|test|describe|suite|bench)(?:\.\w+)*?\.(?:skip|only|todo|fixme)\b"
    r"|(?<![\w.$])(?:x|f)(?:it|test|describe)\s*\(")
_JVM_DECL = re.compile(r"@(?:Test|ParameterizedTest|RepeatedTest|TestFactory|TestTemplate)\b")
_JVM_SKIP = re.compile(r"@(?:Disabled\w*|Ignore|EnabledIf\w*|DisabledIf\w*)\b"
                       r"|\bassume(?:True|False|That)\s*\(")
_PY_DECL = re.compile(r"(?m)^\s*(?:async\s+)?def\s+test\w*\s*\(")
_PY_SKIP = re.compile(r"@(?:pytest\.mark\.(?:skip|skipif|xfail)|unittest\.skip\w*)\b"
                      r"|\bpytest\.skip\s*\(|\bself\.skipTest\s*\(")

LANGUAGES = {
    ".js": "js", ".jsx": "js", ".ts": "js", ".tsx": "js", ".mjs": "js", ".cjs": "js",
    ".mts": "js", ".cts": "js", ".java": "jvm", ".kt": "jvm", ".py": "py",
}
_RULES = {"js": (_JS_DECL, _JS_SKIP), "jvm": (_JVM_DECL, _JVM_SKIP), "py": (_PY_DECL, _PY_SKIP)}

# Kept for callers of the previous version (JS/TS only).
DECL_RE, SKIP_RE = _JS_DECL, _JS_SKIP


def _strip_comments(src: str, lang: str = "js") -> str:
    if lang == "py":
        return re.sub(r"(?m)^\s*#.*$", "", src)
    src = re.sub(r"/\*.*?\*/", "", src, flags=re.S)
    return re.sub(r"(?m)^\s*//.*$", "", src)


def count_test_markers(src: str, lang: str = "js") -> tuple[int, int]:
    """Return (test declarations, skip/disable/focus markers) in a test source."""
    decl, skip = _RULES[lang]
    code = _strip_comments(src, lang)
    return len(decl.findall(code)), len(skip.findall(code))


def _excluded_dirs(cfg: dict, icfg: dict | None = None) -> set[str]:
    dirs = set(cfg.get("exclude_dirs") or [])
    dirs |= set((icfg or {}).get("exclude_dirs") or [])  # older configs
    return dirs


def snapshot_tests(root: Path, icfg: dict, exclude_dirs=None) -> dict[str, tuple[int, int]]:
    pattern = re.compile(icfg.get("file_pattern") or DEFAULT_TEST_FILE_PATTERN)
    excluded = set(exclude_dirs or []) | set(icfg.get("exclude_dirs") or [])
    snap: dict[str, tuple[int, int]] = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in excluded]
        for name in filenames:
            lang = LANGUAGES.get(os.path.splitext(name)[1].lower())
            if not lang or not pattern.search(name):
                continue
            full = Path(dirpath) / name
            try:
                src = full.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue
            snap[full.relative_to(root).as_posix()] = count_test_markers(src, lang)
    return snap


def compare_test_snapshots(before: dict, after: dict) -> list[str]:
    """Describe test weakening between two snapshots ([] if none).

    Moving or merging tests between files is fine as long as the total number
    of declarations does not drop; new skip markers are never fine.
    """
    problems: list[str] = []
    total_before = sum(d for d, _ in before.values())
    total_after = sum(d for d, _ in after.values())
    if total_after < total_before:
        details = []
        for f in sorted(before):
            b = before[f][0]
            a = after.get(f, (0, 0))[0]
            if a < b:
                details.append(f"{f}: {b} -> {a}" + ("" if f in after else " (file removed)"))
        problems.append(f"test declarations dropped from {total_before} to {total_after} ("
                        + "; ".join(details) + ")")
    for f in sorted(after):
        b = before.get(f, (0, 0))[1]
        a = after[f][1]
        if a > b:
            problems.append(f"{f}: skip/only/todo/fixme markers increased from {b} to {a}")
    return problems


# --------------------------------------------------------------------------
# Protected and append-only files
# --------------------------------------------------------------------------

def _iter_files(root: Path, rel: str):
    p = root / rel
    if p.is_file():
        yield p
    elif p.is_dir():
        for dirpath, dirnames, filenames in os.walk(p):
            dirnames[:] = [d for d in dirnames if d != "__pycache__"]
            for name in filenames:
                yield Path(dirpath) / name


def snapshot_files(root: Path, paths) -> dict[str, str]:
    """Map relative path -> sha256 for every file under the given paths."""
    import hashlib
    snap: dict[str, str] = {}
    for rel in paths or []:
        for f in _iter_files(root, rel):
            try:
                snap[f.relative_to(root).as_posix()] = hashlib.sha256(f.read_bytes()).hexdigest()
            except OSError:
                continue
    return snap


def compare_file_snapshots(before: dict, after: dict) -> list[str]:
    problems = []
    for f in sorted(set(before) | set(after)):
        if f not in after:
            problems.append(f"{f}: deleted")
        elif f not in before:
            problems.append(f"{f}: created")
        elif before[f] != after[f]:
            problems.append(f"{f}: modified")
    return problems


def _normalize(text: str) -> str:
    return text.replace("\r\n", "\n").rstrip()


def snapshot_texts(root: Path, paths) -> dict[str, str | None]:
    out: dict[str, str | None] = {}
    for rel in paths or []:
        p = root / rel
        try:
            out[rel] = p.read_text(encoding="utf-8", errors="replace") if p.is_file() else None
        except OSError:
            out[rel] = None
    return out


def compare_append_only(before: dict, after: dict) -> list[str]:
    problems = []
    for rel, old in before.items():
        if old is None:
            continue
        new = after.get(rel)
        if new is None:
            problems.append(f"{rel}: deleted (it is append-only)")
        elif not _normalize(new).startswith(_normalize(old)):
            problems.append(f"{rel}: existing content was changed (it is append-only; only add at the end)")
    return problems


def snapshot_tree(root: Path, exclude_dirs) -> dict[str, str]:
    """Map relative path -> content hash of every project file (for change lists)."""
    import hashlib
    excluded = set(exclude_dirs or [])
    snap: dict[str, str] = {}
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in excluded]
        for name in filenames:
            full = Path(dirpath) / name
            try:
                st = full.stat()
                if st.st_size > 20 * 1024 * 1024:
                    digest = f"size={st.st_size};mtime={st.st_mtime_ns}"
                else:
                    digest = hashlib.sha1(full.read_bytes()).hexdigest()
            except OSError:
                continue
            snap[full.relative_to(root).as_posix()] = digest
    return snap


def changed_files(before: dict, after: dict) -> list[str]:
    """Paths added, modified or deleted between two snapshot_tree results."""
    out = []
    for f in sorted(set(before) | set(after)):
        if f not in before:
            out.append(f"{f} (added)")
        elif f not in after:
            out.append(f"{f} (deleted)")
        elif before[f] != after[f]:
            out.append(f"{f} (modified)")
    return out


# --------------------------------------------------------------------------
# Prompts
# --------------------------------------------------------------------------

def subtask_prompt(s: Subtask, cfg: dict, retry_context: str = "", resume_note: str = "") -> str:
    p = f"""You are executing subtask {s.id} ("{s.title}") of this project in autonomous mode, launched by an orchestrator. Do not ask the user anything.

Follow AGENTS.md. Read the section for {s.id} in {cfg['plan']}, the requirements it references in docs/specs/SPEC.md, and docs/specs/DECISIONS.md.

Rules for this run:
- Execute ONLY subtask {s.id}. Do not start any other subtask.
- Mark {s.id} as IN_PROGRESS in {cfg['progress']} when you start.
- Implement it and write every test listed for it, including any regression tests it names.
- Run the subtask's tests and the FULL unit test suite of the whole project. Never delete, skip, disable or weaken existing tests or acceptance criteria: the orchestrator checks this and rejects the run.
- When everything is green and the acceptance criteria are met: mark {s.id} as DONE in {cfg['progress']} (update the test counts too). Leave validated changes in the working tree; do not stage or commit (the orchestrator commits after it verifies your work).
- If the only outstanding checks are E2E/browser tests that cannot start in your sandbox (for example spawn EPERM), implement all required tests first, record the checks actually run, and mark {s.id} VERIFY_E2E: the orchestrator runs them on the host.
- If you exit before finishing, first write a short handoff in the Notes column of {s.id} in {cfg['progress']}: what is done, what is left, what was tried. Another agent, possibly a different AI tool, may continue from it.
- If you cannot finish after reasonable attempts, mark {s.id} as BLOCKED with a short note and log the reason in docs/specs/DECISIONS.md.
- If a stop condition from AGENTS.md occurs, write the reason to {cfg['stop_file']} and exit without further changes.
"""
    if resume_note:
        p += "\n" + resume_note + "\n"
    if retry_context:
        p += ("\nA previous attempt at this subtask failed the orchestrator's verification:\n"
              + retry_context + "\nFix the cause, without weakening any test.\n")
    return p


def resume_prompt_note(s: Subtask, cfg: dict) -> str:
    return (f"This subtask was already started earlier, possibly by a different AI tool. Read the "
            f"handoff in the Notes column of {s.id} in {cfg['progress']} and inspect the partial "
            "work in the working tree. Continue from there: do not start over or duplicate code.")


def review_prompt(s: Subtask, cfg: dict, review_file: str, changed: list[str]) -> str:
    files = "\n".join(f"- {f}" for f in changed[:200]) or "- (no file changes detected)"
    return f"""You are reviewing subtask {s.id} ("{s.title}"), implemented by another AI agent. You run in autonomous mode, launched by an orchestrator. Do not ask the user anything.

Read AGENTS.md, the section for {s.id} in {cfg['plan']}, the requirements it references in docs/specs/SPEC.md, and docs/specs/DECISIONS.md.

Files changed while implementing {s.id}:
{files}

Review those changes against the subtask. Check that:
- every acceptance criterion is met and every listed test exists;
- the tests assert real behaviour (no empty, tautological or over-mocked tests) and cover the cases the subtask names;
- there are no correctness bugs, security problems, or violations of AGENTS.md or of the architecture in SPEC.md;
- nothing outside the subtask's scope was implemented.
You may build and run the tests. Report only real defects, each with file:line and why it matters; no style preferences.

Do NOT modify any file except {review_file}. Write it in English:

# Review of {s.id}
## Findings
1. ... (or "None")

VERDICT: PASS

The last line must be exactly "VERDICT: PASS" or "VERDICT: CHANGES_REQUESTED". Use CHANGES_REQUESTED only for defects that must be fixed before the subtask can be accepted.
"""


VERDICT_RE = re.compile(r"(?m)^\s*\**VERDICT:\s*(PASS|CHANGES_REQUESTED)\**\s*$")


def parse_verdict(text: str | None) -> str | None:
    found = VERDICT_RE.findall(text or "")
    return found[-1] if found else None


def gate_fix_prompt(label: str, cfg: dict, failure: str) -> str:
    what = ("the final global regression tests" if label == "final"
            else f"the phase-level tests of phase {label}")
    return f"""You are working in autonomous mode, launched by an orchestrator. Do not ask the user anything.

All subtasks are DONE, but {what} fail. Follow AGENTS.md.
This is a regression: find which change broke it and fix the cause so that these tests and the full unit test suite pass. Never delete, skip, disable or weaken tests or acceptance criteria. Leave the verified fix in the working tree and do not stage or commit (the orchestrator does). Log any non-trivial decision in docs/specs/DECISIONS.md.
If a stop condition from AGENTS.md occurs, write the reason to {cfg['stop_file']} and exit.

Test output (tail):
{failure}
"""


def phase_fix_prompt(phase: str, cfg: dict, failure: str) -> str:  # previous name
    return gate_fix_prompt(phase, cfg, failure)


# --------------------------------------------------------------------------
# Orchestration
# --------------------------------------------------------------------------

class Orchestrator:
    def __init__(self, root: Path, cfg: dict, providers, dry_run: bool, review: bool = True,
                 git: "GitCommitter | None" = None):
        self.git = git or GitCommitter(root, cfg, enabled=False)  # tests: no commits by default
        self.root = root
        self.cfg = cfg
        self.providers = [providers] if isinstance(providers, str) else list(providers)
        self.provider = self.providers[0]
        self.exhausted: set[str] = set()
        self.dry_run = dry_run
        self.review_enabled = review
        self.plan_path = root / cfg["plan"]
        self.progress_path = root / cfg["progress"]
        self.stop_path = root / cfg["stop_file"]
        self.log_dir = root / cfg["log_dir"]
        self.timeout = int(cfg["timeout_minutes"]) * 60
        self.test_timeout = int(cfg["test_timeout_minutes"]) * 60
        self.exclude = list(cfg.get("exclude_dirs") or [])
        self.phases_verified: set[str] = set()
        self.final_verified = False
        self.reviewed: set[str] = set()
        self.tree_before: dict[str, dict] = {}

    @property
    def pcfg(self) -> dict:
        return self.cfg["providers"][self.provider]

    # -- providers ---------------------------------------------------------
    def switch_provider(self) -> bool:
        """Mark the current provider exhausted and move to the next one."""
        self.exhausted.add(self.provider)
        for p in self.providers:
            if p not in self.exhausted:
                log(f"switching provider: {self.provider} -> {p}")
                self.provider = p
                return True
        return False

    def launch(self, provider: str, prompt: str, model: str, effort: str,
               log_file: Path) -> tuple[int, str]:
        pc = self.cfg["providers"][provider]
        if pc.get("stdin_prompt"):
            cmd = build_command(pc, "", model, effort)
            return run_agent(cmd, self.root, self.timeout, log_file, stdin_prompt=prompt)
        cmd = build_command(pc, prompt, model, effort)
        return run_agent(cmd, self.root, self.timeout, log_file)

    def quota_hit(self, provider: str, rc: int, out: str) -> bool:
        pats = self.cfg["providers"][provider].get("usage_limit_patterns")
        return rc != 0 and is_usage_limit(out, pats)

    # -- state -------------------------------------------------------------
    def statuses(self, subtasks: list[Subtask]) -> dict[str, str]:
        st = read_statuses(self.progress_path)
        return {s.id: st.get(s.id, "TODO") for s in subtasks}

    def guard_snapshot(self) -> dict:
        """State checked after each agent run: tests, protected, append-only files."""
        icfg = self.cfg.get("test_integrity") or {}
        return {
            "tests": (snapshot_tests(self.root, icfg, self.exclude)
                      if icfg.get("enabled", True) else None),
            "protected": snapshot_files(self.root, self.cfg.get("protected_paths")),
            "append": snapshot_texts(self.root, self.cfg.get("append_only_paths")),
        }

    def guard_violations(self, before: dict) -> list[str]:
        after = self.guard_snapshot()
        problems: list[str] = []
        if before["tests"] is not None:
            problems += ["tests removed or disabled: " + p
                         for p in compare_test_snapshots(before["tests"], after["tests"] or {})]
        problems += ["protected file " + p
                     for p in compare_file_snapshots(before["protected"], after["protected"])]
        problems += compare_append_only(before["append"], after["append"])
        return problems

    def tree_snapshot(self) -> dict:
        return snapshot_tree(self.root, self.exclude)

    def record(self, rec: dict, **extra) -> None:
        """Append one attempt to <log_dir>/runs.jsonl (history across runs)."""
        entry = {"time": _dt.datetime.now().isoformat(timespec="seconds"), **rec, **extra}
        try:
            self.log_dir.mkdir(parents=True, exist_ok=True)
            with open(self.log_dir / "runs.jsonl", "a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except OSError as exc:
            log(f"warning: could not write runs.jsonl ({exc})")

    def stop_requested(self) -> bool:
        return self.stop_path.exists() and self.stop_path.read_text(encoding="utf-8").strip() != ""

    # -- git ---------------------------------------------------------------
    def commit(self, subject: str, body: list[str] | None = None) -> bool:
        """Commit through the orchestrator. On failure write the stop file and return False."""
        try:
            self.git.commit(subject, body)
            return True
        except GitError as exc:
            self.stop_path.parent.mkdir(parents=True, exist_ok=True)
            self.stop_path.write_text(
                f"Git commit failed: {subject}\n\n{exc}\n\n"
                "The work is on disk and verified. Fix the cause (identity, hook...), commit it "
                "yourself or rerun with --allow-dirty, delete this file and run again.\n",
                encoding="utf-8")
            log(f"git: {exc}")
            return False

    def commit_result(self, s: Subtask, result: str) -> bool:
        """Commit a finished subtask: DONE as feat/chore, BLOCKED as wip (partial work)."""
        if not self.git.enabled:
            return True
        if result == "BLOCKED" and not self.git.commit_blocked:
            return True
        model = s.model_for(self.provider)
        body = []
        if s.requirements:
            body.append("Requirements: " + ", ".join(s.requirements))
        body.append(f"Agent: {self.provider} {model} (effort {s.effort})")
        if result == "DONE":
            kind = "chore" if s.phase == "P0" else "feat"
            return self.commit(f"{kind}({s.id}): {s.title}", body)
        return self.commit(f"wip({s.id}): {s.title} (BLOCKED, partial work)", body)

    # -- one subtask -------------------------------------------------------
    def run_subtask(self, s: Subtask, all_subtasks: list[Subtask], retry_context: str = "") -> str:
        """Run and verify one subtask. Returns DONE, BLOCKED, QUOTA or STOP."""
        model = s.model_for(self.provider)
        max_attempts = int(self.cfg["max_attempts"])
        # Baselines taken once: a later attempt must not inherit an earlier
        # attempt's deleted tests or edited protected files as the new normal.
        guard_before = self.guard_snapshot()
        self.tree_before.setdefault(s.id, self.tree_snapshot())
        resume = resume_prompt_note(s, self.cfg) if self.statuses(all_subtasks)[s.id] in (
            "IN_PROGRESS", "VERIFY_E2E") else ""
        for attempt in range(1, max_attempts + 1):
            log(f"{s.id} attempt {attempt}/{max_attempts} | {self.provider} | model={model} effort={s.effort}")
            prompt = subtask_prompt(s, self.cfg, retry_context, resume)
            log_file = self.log_dir / f"{s.id}-attempt{attempt}-{self.provider}.log"
            started = _dt.datetime.now()
            rc, out = self.launch(self.provider, prompt, model, s.effort, log_file)
            log(f"{s.id} agent exited with {rc} (log: {log_file.relative_to(self.root)})")
            rec = dict(subtask=s.id, attempt=attempt, provider=self.provider, model=model,
                       effort=s.effort, exit_code=rc,
                       agent_seconds=round((_dt.datetime.now() - started).total_seconds()))

            if self.stop_requested():
                self.record(rec, outcome="stop")
                return "STOP"

            status = self.statuses(all_subtasks)[s.id]
            if self.quota_hit(self.provider, rc, out):
                changed = changed_files(self.tree_before[s.id], self.tree_snapshot())
                note = (f"Paused: {self.provider} usage limit. Partial work in the working tree "
                        f"({len(changed)} files changed). Next agent: continue from it.")
                write_status(self.progress_path, s.id, "IN_PROGRESS", note)
                log(f"{s.id}: {self.provider} usage limit reached")
                self.record(rec, outcome="quota", changed_files=changed[:50])
                return "QUOTA"

            violations = self.guard_violations(guard_before)
            if status == "BLOCKED" and not violations:
                log(f"{s.id} marked BLOCKED by the agent")
                self.record(rec, outcome="blocked_by_agent")
                return "BLOCKED"

            tests_ok, test_out = run_shell(self.cfg.get("unit_test_command"),
                                           self.root, self.test_timeout)
            reasons = []
            if violations:
                reasons.append("forbidden changes (see AGENTS.md); restore or redo them properly:\n- "
                               + "\n- ".join(violations))
            if rc != 0:
                reasons.append(f"agent exited with code {rc}; output tail:\n{tail(out, 40)}")
            if status not in ("DONE", "VERIFY_E2E"):
                reasons.append(f"{s.id} is '{status}' in {self.cfg['progress']}, expected DONE or VERIFY_E2E")
            if not tests_ok:
                reasons.append("full unit test suite failed:\n" + tail(test_out))

            if not reasons and status == "VERIFY_E2E":
                commands = resolve_commands(self.cfg.get("phase_test_command"))
                log(f"{s.id}: verifying deferred E2E tests on the host")
                passed, output = run_shell(commands, self.root, self.test_timeout)
                self.log_dir.mkdir(parents=True, exist_ok=True)
                (self.log_dir / f"{s.id}-host-e2e.log").write_text(output, encoding="utf-8")
                if not commands or not passed:
                    reasons.append("host E2E verification failed:\n" + tail(output))
                elif not write_status(self.progress_path, s.id, "DONE",
                                      "Host build and E2E suite passed; see host-e2e log"):
                    reasons.append("could not update progress after host verification")

            if not reasons:
                log(f"{s.id} verified: DONE")
                self.record(rec, outcome="done")
                return "DONE"

            self.record(rec, outcome="failed_verification",
                        reasons=[r.splitlines()[0] for r in reasons])
            retry_context = clip("\n\n".join(reasons),
                                 int(self.cfg.get("max_retry_context_chars") or 0))
            resume = ""
            log(f"{s.id} verification failed: " + "; ".join(r.splitlines()[0] for r in reasons))
            if status in ("DONE", "VERIFY_E2E", "BLOCKED"):
                write_status(self.progress_path, s.id, "IN_PROGRESS")

        note = f"orchestrator: failed verification after {max_attempts} attempts, see {self.cfg['log_dir']}"
        write_status(self.progress_path, s.id, "BLOCKED", note)
        log(f"{s.id} -> BLOCKED")
        return "BLOCKED"

    # -- cross-provider review ---------------------------------------------
    def needs_review(self, s: Subtask) -> bool:
        if not self.review_enabled:
            return False
        if s.review is not None:
            return s.review
        return s.tier in ((self.cfg.get("review") or {}).get("tiers") or [])

    def pick_reviewer(self, s: Subtask) -> str | None:
        """The next provider after the implementer that is usable for s."""
        n = len(self.providers)
        start = self.providers.index(self.provider)
        for i in range(1, n):
            p = self.providers[(start + i) % n]
            if p in self.exhausted or p == self.provider or not s.model_for(p):
                continue
            if self.dry_run or shutil.which(self.cfg["providers"][p]["command"][0]):
                return p
        return None

    def review_subtask(self, s: Subtask, subtasks: list[Subtask]) -> str:
        """Review a verified subtask with another provider. Returns the
        subtask's final result: DONE, BLOCKED, QUOTA or STOP."""
        reviewer = self.pick_reviewer(s)
        rec = dict(subtask=f"{s.id}-review", implementer=self.provider, provider=reviewer)
        if not reviewer:
            log(f"{s.id}: review skipped (no other provider available)")
            self.record(rec, outcome="review_skipped")
            return "DONE"
        rdir = (self.cfg.get("review") or {}).get("dir") or "docs/specs/reviews"
        review_rel = f"{rdir.rstrip('/')}/{s.id}.md"
        review_path = self.root / review_rel
        review_path.parent.mkdir(parents=True, exist_ok=True)
        before = self.tree_snapshot()
        changed = [f for f in changed_files(self.tree_before.get(s.id, before), before)
                   if not f.startswith(review_rel + " ")]
        model = s.model_for(reviewer)
        log(f"{s.id}: review by {reviewer} | model={model} effort={s.effort}")
        started = _dt.datetime.now()
        rc, out = self.launch(reviewer, review_prompt(s, self.cfg, review_rel, changed),
                              model, s.effort, self.log_dir / f"{s.id}-review-{reviewer}.log")
        rec.update(model=model, exit_code=rc,
                   agent_seconds=round((_dt.datetime.now() - started).total_seconds()))
        if self.stop_requested():
            self.record(rec, outcome="stop")
            return "STOP"
        if self.quota_hit(reviewer, rc, out):
            self.exhausted.add(reviewer)
            log(f"{s.id}: review skipped ({reviewer} usage limit reached)")
            self.record(rec, outcome="review_skipped_quota")
            return "DONE"
        touched = [f for f in changed_files(before, self.tree_snapshot())
                   if not f.startswith(review_rel + " ")]
        text = review_path.read_text(encoding="utf-8", errors="replace") if review_path.exists() else ""
        verdict = parse_verdict(text)
        self.record(rec, outcome="review", verdict=verdict, reviewer_modified=touched[:50])
        if verdict == "PASS" and not touched:
            log(f"{s.id}: review PASS ({review_rel})")
            return "DONE"
        if verdict is None and not touched:
            log(f"warning: {s.id}: review inconclusive (no verdict in {review_rel}); keeping DONE")
            return "DONE"
        log(f"{s.id}: review requested changes ({review_rel}); back to the implementer")
        write_status(self.progress_path, s.id, "IN_PROGRESS",
                     f"Review by {reviewer} requested changes: see {review_rel}")
        context = (f"A review by another AI agent ({reviewer}) requested changes. Address every "
                   f"finding in {review_rel}: fix real defects, and under each finding add a line "
                   "saying what you changed or why it is not a defect. Then verify again.\n\n"
                   + clip(text, 4000))
        if touched:
            context += ("\n\nThe reviewer modified these files although it should not have; "
                        "check that its edits are correct:\n- " + "\n- ".join(touched[:50]))
        return self.run_subtask(s, subtasks, retry_context=context)

    # -- gates (phase / final) ---------------------------------------------
    def verify_gate(self, label: str, cmd, subtasks: list[Subtask]) -> str:
        """Run a gate and try to fix it. Returns ok, fail, stop or quota."""
        cmd = resolve_commands(cmd)
        if not cmd:
            if label != "final":
                log(f"warning: phase {label} complete but phase_test_command is not configured; "
                    "no build or E2E gate was run")
            return "ok"
        name = "final regression" if label == "final" else f"phase {label}"
        log(f"{name}: running gate tests")
        ok, out = run_shell(cmd, self.root, self.test_timeout)
        self.log_dir.mkdir(parents=True, exist_ok=True)
        (self.log_dir / f"{label}-gate.log").write_text(out, encoding="utf-8")
        if ok:
            log(f"{name} tests passed")
            return "ok"
        # Cross-subtask regressions are hard: use the strongest tier in the plan.
        lead = min(subtasks, key=lambda s: (TIER_RANK.get(s.tier, 9),
                                            label != "final" and s.phase != label))
        guard_before = self.guard_snapshot()
        attempt = 0
        while attempt < int(self.cfg["max_attempts"]):
            attempt += 1
            model = lead.model_for(self.provider)
            log(f"{name} tests failed: fix attempt {attempt} | {self.provider} | model={model}")
            started = _dt.datetime.now()
            rc, agent_out = self.launch(self.provider, gate_fix_prompt(label, self.cfg, tail(out)),
                                        model, "high",
                                        self.log_dir / f"{label}-fix-attempt{attempt}-{self.provider}.log")
            rec = dict(subtask=f"{label}-gate-fix", attempt=attempt, provider=self.provider,
                       model=model, effort="high", exit_code=rc,
                       agent_seconds=round((_dt.datetime.now() - started).total_seconds()))
            if self.stop_requested():
                self.record(rec, outcome="stop")
                return "stop"
            if self.quota_hit(self.provider, rc, agent_out):
                self.record(rec, outcome="quota")
                if not self.switch_provider():
                    return "quota"
                attempt -= 1  # the attempt did not really happen
                continue
            ok, out = run_shell(cmd, self.root, self.test_timeout)
            unit_ok, unit_out = run_shell(self.cfg.get("unit_test_command"),
                                          self.root, self.test_timeout)
            violations = self.guard_violations(guard_before)
            if ok and unit_ok and not violations:
                log(f"{name} tests passed after fix")
                self.record(rec, outcome="done")
                if not self.commit(f"fix({label}): make {'final regression' if label == 'final' else 'phase'} tests pass",
                                   [f"Agent: {self.provider} {model} (effort high)"]):
                    return "stop"
                return "ok"
            self.record(rec, outcome="failed_verification")
            if not unit_ok:
                out = out + "\n\nUnit suite:\n" + unit_out
            if violations:
                log(f"{name} fix made forbidden changes: " + "; ".join(violations))
                out = (out + "\n\nForbidden changes (see AGENTS.md); restore them:\n- "
                       + "\n- ".join(violations))
        return "fail"

    def verify_phase(self, phase: str, subtasks: list[Subtask]) -> bool:  # previous API
        return self.verify_gate(phase, self.cfg.get("phase_test_command"), subtasks) == "ok"

    # -- main loop ---------------------------------------------------------
    def run(self, subtasks: list[Subtask], selected: set[str]) -> int:
        if self.dry_run:
            return self.dry(subtasks, selected)
        if self.stop_requested():
            log(f"stop file present ({self.cfg['stop_file']}); resolve it and delete it first")
            return 3
        resuming = any(v in ("IN_PROGRESS", "VERIFY_E2E") for v in self.statuses(subtasks).values())
        try:
            self.git.prepare(resuming)
        except GitError as exc:
            log(f"git: {exc}")
            return 1
        attempted: set[str] = set()
        while True:
            st = self.statuses(subtasks)
            ready = [s for s in subtasks
                     if s.id in selected and s.id not in attempted
                     and st[s.id] in ("TODO", "IN_PROGRESS", "VERIFY_E2E")
                     and all(st.get(d) == "DONE" for d in s.depends_on)]
            if not ready:
                break
            s = min(ready, key=lambda x: (int(re.sub(r"\D", "", x.phase) or 0), x.order))
            attempted.add(s.id)
            result = self.run_subtask(s, subtasks)
            if result == "DONE" and s.id not in self.reviewed and self.needs_review(s):
                self.reviewed.add(s.id)  # one review round per subtask and run
                result = self.review_subtask(s, subtasks)
            if result == "QUOTA":
                if not self.switch_provider():
                    log("every provider reached its usage limit: rerun when quota is available")
                    return 3
                attempted.discard(s.id)  # the next provider continues the same subtask
                continue
            if result == "STOP":
                log(f"stopped: see {self.cfg['stop_file']}")
                return 3
            if result in ("DONE", "BLOCKED") and not self.commit_result(s, result):
                log(f"stopped: see {self.cfg['stop_file']}")
                return 3
            st = self.statuses(subtasks)
            phase_ids = [x.id for x in subtasks if x.phase == s.phase]
            if (s.phase not in self.phases_verified
                    and all(st[i] == "DONE" for i in phase_ids)):
                gate = self.verify_gate(s.phase, self.cfg.get("phase_test_command"), subtasks)
                if gate != "ok":
                    log(f"phase {s.phase} gate: {gate}; stopping before the next phase")
                    return 3
                self.phases_verified.add(s.phase)
        st = self.statuses(subtasks)
        if (resolve_commands(self.cfg.get("final_test_command")) and not self.final_verified
                and all(st[x.id] == "DONE" for x in subtasks)):
            gate = self.verify_gate("final", self.cfg.get("final_test_command"), subtasks)
            if gate != "ok":
                log(f"final regression gate: {gate}")
                return 3
            self.final_verified = True
        return self.report(subtasks, selected)

    def report(self, subtasks: list[Subtask], selected: set[str]) -> int:
        st = self.statuses(subtasks)
        sel = [s for s in subtasks if s.id in selected]
        done = [s.id for s in sel if st[s.id] == "DONE"]
        blocked = [s.id for s in sel if st[s.id] == "BLOCKED"]
        pending = [s.id for s in sel if st[s.id] not in ("DONE", "BLOCKED")]
        log(f"summary: {len(done)}/{len(sel)} DONE")
        if blocked:
            log("BLOCKED: " + ", ".join(blocked))
        if pending:
            log("not reachable (dependencies not DONE):")
            for sid in pending:
                roots = blocking_roots(sid, subtasks, st, selected)
                why = ", ".join(roots) if roots else "unknown"
                log(f"  {sid} <- {why}")
        return 0 if len(done) == len(sel) else 2

    def dry(self, subtasks: list[Subtask], selected: set[str]) -> int:
        st = self.statuses(subtasks)
        sim = dict(st)
        order = []
        while True:
            ready = [s for s in subtasks
                     if s.id in selected and sim[s.id] in ("TODO", "IN_PROGRESS", "VERIFY_E2E")
                     and all(sim.get(d) == "DONE" for d in s.depends_on)]
            if not ready:
                break
            s = min(ready, key=lambda x: (int(re.sub(r"\D", "", x.phase) or 0), x.order))
            sim[s.id] = "DONE"
            order.append(s)
        if not order:
            log("nothing to run")
        print("providers (in order): " + ", ".join(self.providers))
        for s in order:
            cmd = build_command(self.pcfg, "<prompt>", s.model_for(self.provider), s.effort)
            cmd[0] = os.path.basename(cmd[0])
            extra = ""
            if self.needs_review(s):
                reviewer = self.pick_reviewer(s)
                extra = f"  [review by {reviewer}]" if reviewer else "  [review: no other provider]"
            print(f"{s.id:<8} {s.title[:40]:<40} {s.tier} {s.effort:<6} -> {' '.join(cmd)}{extra}")
            for p in self.providers[1:]:
                print(f"{'':<8} {'':<40} {'':<2} {'':<6}    fallback {p}: {s.model_for(p)}")
        unreachable = [s.id for s in subtasks if s.id in selected and sim[s.id] in ("TODO", "IN_PROGRESS", "VERIFY_E2E")]
        if unreachable:
            print("unreachable (blocked dependencies): " + ", ".join(unreachable))
        return 0


def blocking_roots(sid: str, subtasks: list[Subtask], st: dict, selected: set[str]) -> list[str]:
    """The non-DONE dependencies at the bottom of sid's chain, with the reason.

    A root is a dependency that is BLOCKED, outside the selection, or not DONE
    although all its own dependencies are DONE (e.g. left IN_PROGRESS).
    """
    by_id = {s.id: s for s in subtasks}
    roots: list[str] = []
    seen: set[str] = set()

    def walk(cur: str) -> None:
        for d in by_id[cur].depends_on:
            if d in seen or st.get(d) == "DONE":
                continue
            seen.add(d)
            status = st.get(d, "TODO")
            pending_deps = [x for x in by_id[d].depends_on if st.get(x) != "DONE"]
            if status == "BLOCKED":
                roots.append(f"{d} BLOCKED")
            elif d not in selected:
                roots.append(f"{d} {status}, not selected in this run")
            elif not pending_deps:
                roots.append(f"{d} {status}")
            else:
                walk(d)

    walk(sid)
    return roots


def config_warnings(user_cfg: dict) -> list[str]:
    """Keys in orchestrator.json that the orchestrator does not know (typos)."""
    warnings = [f"unknown key '{k}'" for k in user_cfg if k not in DEFAULT_CONFIG]
    known_provider_keys = {"command", "effort_args", "usage_limit_patterns", "stdin_prompt"}
    for name, pc in (user_cfg.get("providers") or {}).items():
        if not isinstance(pc, dict):
            warnings.append(f"providers.{name} must be an object")
            continue
        warnings += [f"unknown key 'providers.{name}.{k}'" for k in pc if k not in known_provider_keys]
        if name not in DEFAULT_CONFIG["providers"] and "command" not in pc:
            warnings.append(f"providers.{name} has no 'command'")
    for section in ("test_integrity", "review", "git"):
        sub = user_cfg.get(section)
        if isinstance(sub, dict):
            allowed = set(DEFAULT_CONFIG[section]) | ({"exclude_dirs"} if section == "test_integrity" else set())
            warnings += [f"unknown key '{section}.{k}'" for k in sub if k not in allowed]
    order = user_cfg.get("provider_order")
    if order is not None and not isinstance(order, list):
        warnings.append("provider_order must be a list such as [\"claude\", \"codex\", \"gemini\"]")
    return warnings


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        # os.kill(pid, 0) would terminate the process on Windows.
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH", "/FO", "CSV"],
                             capture_output=True, text=True, stdin=subprocess.DEVNULL).stdout
        return f'"{pid}"' in out
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def acquire_lock(path: Path) -> str | None:
    """Create the run lock. Returns None on success, or why it is held."""
    path.parent.mkdir(parents=True, exist_ok=True)
    for _ in range(2):
        try:
            fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except FileExistsError:
            try:
                info = json.loads(path.read_text(encoding="utf-8"))
                pid = int(info.get("pid", 0))
            except (OSError, ValueError, AttributeError):
                info, pid = {}, 0
            if _pid_alive(pid):
                return f"another orchestrator (pid {pid}, started {info.get('started')}) holds {path}"
            log(f"removing stale lock {path} (pid {pid} is not running)")
            try:
                path.unlink()
            except OSError:
                pass
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump({"pid": os.getpid(),
                       "started": _dt.datetime.now().isoformat(timespec="seconds")}, fh)
        return None
    return f"could not create {path}"


def print_status(root: Path, cfg: dict, subtasks: list[Subtask]) -> None:
    st = read_statuses(root / cfg["progress"])
    phases: dict[str, list[Subtask]] = {}
    for s in subtasks:
        phases.setdefault(s.phase, []).append(s)
    for ph, items in phases.items():
        done = sum(1 for s in items if st.get(s.id, "TODO") == "DONE")
        print(f"{ph}: {done}/{len(items)} DONE")
        for s in items:
            print(f"  {s.id:<8} {st.get(s.id, 'TODO'):<12} {s.title}")


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------

def main(argv=None) -> int:
    # Windows consoles default to a legacy code page; plan titles may contain any Unicode.
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except (AttributeError, ValueError):
            pass
    ap = argparse.ArgumentParser(description="Run agentic-app-spec subtasks unattended.")
    ap.add_argument("--provider",
                    help="agent CLI(s) to use, comma-separated in order of preference "
                         "(e.g. claude,codex,gemini). When one reaches its usage limit the "
                         "next one continues. Default: provider_order, else default_provider")
    ap.add_argument("--root", default=".", help="project root (default: current directory)")
    ap.add_argument("--config", default="orchestrator.json", help="config file relative to root")
    ap.add_argument("--phase", action="append", help="only run subtasks of this phase (repeatable)")
    ap.add_argument("--only", action="append", help="only run this subtask id (repeatable)")
    ap.add_argument("--max-attempts", type=int)
    ap.add_argument("--timeout-minutes", type=int)
    ap.add_argument("--no-review", action="store_true", help="skip cross-provider reviews in this run")
    ap.add_argument("--no-commit", action="store_true",
                    help="do not let the orchestrator create git commits (default: it does)")
    ap.add_argument("--allow-dirty", action="store_true",
                    help="start even if the working tree has uncommitted changes (they join the first commit)")
    ap.add_argument("--co-authored-by", metavar="'Name <email>'",
                    help="add a Co-Authored-By trailer to every commit (default: none)")
    ap.add_argument("--dry-run", action="store_true", help="show the execution order and commands")
    ap.add_argument("--status", action="store_true", help="print progress and exit")
    args = ap.parse_args(argv)

    root = Path(args.root).resolve()
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    cfg_path = root / args.config
    if cfg_path.exists():
        try:
            user_cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            print(f"error: invalid {cfg_path}: {exc}", file=sys.stderr)
            return 1
        if not isinstance(user_cfg, dict):
            print(f"error: {cfg_path} must contain a JSON object", file=sys.stderr)
            return 1
        for w in config_warnings(user_cfg):
            log(f"warning: {args.config}: {w}")
        cfg = deep_merge(cfg, user_cfg)
    if args.max_attempts:
        cfg["max_attempts"] = args.max_attempts
    if args.timeout_minutes:
        cfg["timeout_minutes"] = args.timeout_minutes
    if args.provider:
        providers = [p.strip() for p in args.provider.split(",") if p.strip()]
    else:
        providers = list(cfg.get("provider_order") or [cfg.get("default_provider", "claude")])
    unknown_p = [p for p in providers if p not in cfg["providers"]]
    if not providers or unknown_p or len(set(providers)) != len(providers):
        print(f"error: invalid provider list {providers}; configured: "
              f"{', '.join(sorted(cfg['providers']))}", file=sys.stderr)
        return 1

    try:
        subtasks = load_plan(root / cfg["plan"])
    except PlanError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if args.status:
        print_status(root, cfg, subtasks)
        return 0

    errors = validate_plan(subtasks, providers)
    if errors:
        print("plan errors:\n  " + "\n  ".join(errors), file=sys.stderr)
        return 1

    selected = {s.id for s in subtasks}
    if args.phase:
        selected = {s.id for s in subtasks if s.phase in args.phase}
    if args.only:
        unknown = set(args.only) - {s.id for s in subtasks}
        if unknown:
            print(f"error: unknown subtask id(s): {', '.join(sorted(unknown))}", file=sys.stderr)
            return 1
        selected = selected & set(args.only) if args.phase else set(args.only)

    if not args.dry_run:
        if not resolve_commands(cfg.get("unit_test_command")):
            log("warning: unit_test_command not configured; relying on the agent's own report")
        for p in providers:
            pc = cfg["providers"][p]
            exe = shutil.which(pc["command"][0])
            if not exe:
                print(f"error: '{pc['command'][0]}' (provider {p}) not found in PATH",
                      file=sys.stderr)
                return 1
            if unsafe_prompt_arg(pc, exe):
                print(f"error: provider {p} passes the prompt as an argument to {exe}; Windows "
                      "batch launchers truncate multi-line arguments. Set \"stdin_prompt\": true "
                      "and remove {prompt} from its command.", file=sys.stderr)
                return 1
        if (root / "package.json").exists():
            # Keep npm's cache inside the project: sandboxed agents often cannot
            # write to the user-level cache.
            os.environ.setdefault("npm_config_cache",
                                  str((root / cfg["log_dir"]).parent / "npm-cache"))

    committer = GitCommitter(root, cfg, enabled=not args.no_commit, allow_dirty=args.allow_dirty,
                             co_authored_by=args.co_authored_by)
    orch = Orchestrator(root, cfg, providers, args.dry_run, review=not args.no_review, git=committer)
    if args.dry_run:
        return orch.run(subtasks, selected)
    lock = (root / cfg["log_dir"]).parent / "orchestrator.lock"
    held = acquire_lock(lock)
    if held:
        print(f"error: {held}", file=sys.stderr)
        return 1
    try:
        return orch.run(subtasks, selected)
    finally:
        try:
            lock.unlink()
        except OSError:
            pass


if __name__ == "__main__":
    sys.exit(main())
