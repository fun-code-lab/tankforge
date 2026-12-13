# Using `orchestrate.py`

`tools/orchestrate.py` runs the subtasks of the plan unattended, one at a time,
with a coding agent CLI: Claude Code, Codex or Gemini CLI. For each subtask it
launches a tool with the model of the subtask's tier and its effort, as
declared in `docs/specs/PLAN.md`, then verifies the result itself before moving
on. When a tool reaches its usage limit, the next tool in your list continues
the same subtask.

It needs Python 3.9+ and only the standard library (PyYAML is used if installed).

## Before you start

1. Install the agent CLIs you want to use and sign in: `claude`, `codex` and/or
   `gemini` must be on `PATH`.
2. Install the project's dependencies so the test commands in
   `orchestrator.json` work.
3. Check `orchestrator.json` at the project root (see [Configuration](#configuration)).
4. Run it from an independent terminal at the project root. Unattended runs
   give the agents broad permissions: prefer a devcontainer or disposable VM.

## Commands

| Command | What it does |
|---|---|
| `python tools/orchestrate.py` | Run everything pending with `provider_order` (or `default_provider`) |
| `python tools/orchestrate.py --provider claude,codex,gemini` | Tools in order of preference; the next one takes over when one runs out of quota |
| `python tools/orchestrate.py --provider codex` | Use only Codex |
| `python tools/orchestrate.py --phase P3` | Only subtasks of phase P3 (repeatable) |
| `python tools/orchestrate.py --only P3.S2` | Only this subtask (repeatable) |
| `python tools/orchestrate.py --dry-run` | Show order, commands, fallback models and reviewers; run nothing |
| `python tools/orchestrate.py --status` | Print the progress of every phase and subtask |
| `--no-review` | Skip cross-tool reviews in this run |
| `--no-commit` | Do not let the orchestrator create git commits in this run (default: it does) |
| `--allow-dirty` | Start even if the working tree has uncommitted changes (they join the first commit) |
| `--co-authored-by "Name <email>"` | Add a `Co-Authored-By` trailer to every commit (default: none) |
| `--max-attempts N` | Override `max_attempts` for this run |
| `--timeout-minutes N` | Override the per-agent-run timeout for this run |
| `--root PATH` / `--config FILE` | Other project root / config file (relative to root) |

Always start with `--dry-run` after changing the plan or the configuration.
The plan is validated for **every** tool in the list: each subtask needs a
model for each of them (normally through the model matrix).

## What happens during a run

1. The next subtask is the one with status `TODO`, `IN_PROGRESS` or
   `VERIFY_E2E` whose dependencies are all `DONE` (lowest phase first, then plan
   order).
2. The current tool is launched with a prompt telling it to execute only that
   subtask, following `AGENTS.md`. The prompt goes on **stdin** (see
   [Windows note](#windows-note)). If the subtask was already started, the
   prompt tells the tool to continue from the handoff in `PROGRESS.md` and the
   working tree.
3. The orchestrator then verifies, independently of what the agent reports:
   - the agent exited with code 0;
   - the subtask is `DONE` (or `VERIFY_E2E`) in `docs/specs/PROGRESS.md`;
   - `unit_test_command` passes;
   - no test was removed or disabled compared to before the subtask (JS/TS,
     Java/Kotlin and Python test files: `.skip`, `.only`, `xit`, `@Disabled`,
     `@Ignore`, `pytest.mark.skip`...). Moving tests between files is fine as
     long as the total does not drop;
   - no protected file was changed and `DECISIONS.md` was only appended to.
4. If the subtask is `VERIFY_E2E` (the agent could not start the E2E tests in
   its sandbox), the orchestrator runs `phase_test_command` on the host and
   marks it `DONE` only if it passes.
5. On failure it retries with the failure output (clipped to
   `max_retry_context_chars`). After `max_attempts` failures the subtask is
   marked `BLOCKED` and the run continues with subtasks that do not depend on it.
6. **Review** (optional): if the subtask's tier is in `review.tiers`, or the
   subtask says `review: true`, the next available tool in the list reviews the
   files changed by the subtask and writes `docs/specs/reviews/<ID>.md`, ending
   with `VERDICT: PASS` or `VERDICT: CHANGES_REQUESTED`. On changes requested
   (or if the reviewer edited code), the implementing tool gets one more round
   with the findings, verified as in step 3. With a single tool available the
   review is skipped with a warning.
7. **Phase gate:** when every subtask of a phase is `DONE`, `phase_test_command`
   runs. If it fails, a tool gets up to `max_attempts` fix attempts with the
   strongest model of the plan; if it still fails, the run stops before the
   next phase.
8. **Final gate:** when the whole plan is `DONE`, `final_test_command` runs (the
   global regression run), with the same fix attempts.

## Git commits

Agents never touch git (their sandbox may not even be allowed to write to `.git`).
The orchestrator process commits **by default**, after it has verified the work:

| When | Commit |
|---|---|
| A subtask is verified `DONE` (and reviewed, if configured) | `feat(P1.S2): <title>` (`chore(...)` for phase P0) with `Requirements:` and `Agent:` lines |
| A subtask ends `BLOCKED` | `wip(P1.S2): <title> (BLOCKED, partial work)`, so the tree stays clean (`git.commit_blocked`) |
| A phase or final gate passes after a fix | `fix(P1): make phase tests pass` |
| The root is not in a repository | `git init` and an initial commit of what is there (`git.init_if_missing`) |

Rules: nothing is committed while a subtask is paused for quota (the next tool
continues on the same working tree); only files under the project root are
staged, honouring `.gitignore`, and never `.orchestrator/`; hooks are never
skipped; nothing is pushed, amended or reset. `user.name` and `user.email` must
be configured. The run refuses to start on a dirty working tree (the changes
would end up in the first subtask's commit) unless `--allow-dirty` is given, or
a subtask is `IN_PROGRESS` (resuming after a pause). If a commit or a hook
fails, the run writes `STOP.md` and exits with code 3; the verified work is on
disk, so commit it yourself or rerun with `--allow-dirty`.

The `Co-Authored-By` trailer is **off by default**. Turn it on with
`--co-authored-by "Name <email>"` or `git.co_authored_by` in `orchestrator.json`.
Turn all commits off with `--no-commit` or `"git": {"commit": false}`. The
`Commit` column of `PROGRESS.md` is not filled in: use `git log`.

## Switching tools on quota

When a tool's output ends with a usage-limit message (`usage_limit_patterns`),
the orchestrator:

1. leaves the subtask `IN_PROGRESS` with a note in `PROGRESS.md` (partial work
   stays in the working tree);
2. switches to the next tool in the list, which continues the same subtask
   with its own model for that tier;
3. stops with exit code 3 when every tool in the list is out of quota. Rerun
   later: it resumes from `PROGRESS.md`.

## Stopping and resuming

The run stops (exit code 3) when:

- an agent writes `docs/specs/STOP.md` (a stop condition from `AGENTS.md`):
  read it, resolve the issue, **delete the file** and run again;
- every tool in the list reached its usage limit;
- a phase or final gate keeps failing after the fix attempts.

You can also stop it with Ctrl+C. In every case it resumes from `PROGRESS.md`
on the next run. If a subtask ended `BLOCKED`, read its note and
`DECISIONS.md`, fix the cause, set it back to `TODO` in `PROGRESS.md` and rerun.

Only one orchestrator can run per project: `.orchestrator/orchestrator.lock`
holds the process id. A lock left by a process that no longer exists is
removed automatically.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | All selected subtasks `DONE` (and the final gate passed, if configured and reached) |
| 1 | Configuration or plan error, agent CLI not found, or another run holds the lock |
| 2 | Finished with `BLOCKED` or unreachable subtasks |
| 3 | Stop file, every tool out of quota, a gate still failing, or a git commit failed |

At the end, unreachable subtasks are listed with the root cause, for example
`P2.S2 <- P1.S1 BLOCKED`.

## Logs and history

Everything goes under `.orchestrator/` (git-ignored):

| File | Content |
|---|---|
| `logs/<id>-attempt<n>-<tool>.log` | Command, full prompt and full output of each agent run |
| `logs/<id>-review-<tool>.log` | Review runs |
| `logs/<id>-host-e2e.log` | Host E2E verification of a `VERIFY_E2E` subtask |
| `logs/<phase or final>-gate.log` | Gate test output |
| `logs/<phase or final>-fix-attempt<n>-<tool>.log` | Gate fix runs |
| `logs/runs.jsonl` | One JSON line per agent run: subtask, tool, model, effort, exit code, seconds, outcome, failure reasons, review verdict |
| `orchestrator.lock` | Present only while a run is active |

## Configuration

`orchestrator.json` at the project root overrides the defaults in
`DEFAULT_CONFIG` (nested objects are merged; **lists replace** the default list,
so repeat the defaults you want to keep). Unknown keys produce a warning.

| Key | Default | Meaning |
|---|---|---|
| `plan` | `docs/specs/PLAN.md` | Plan with the model matrix and subtask YAML blocks |
| `progress` | `docs/specs/PROGRESS.md` | Status table |
| `stop_file` | `docs/specs/STOP.md` | Stop request written by agents |
| `log_dir` | `.orchestrator/logs` | Logs and `runs.jsonl` |
| `unit_test_command` | `null` | Full unit suite of the whole project. Without it the agent's own report is trusted |
| `phase_test_command` | `null` | Phase gate and host E2E: integration, E2E and regression tests of all phases so far |
| `final_test_command` | `null` | Global regression run when the whole plan is `DONE` |
| `max_attempts` | `3` | Attempts per subtask and per gate fix |
| `timeout_minutes` | `60` | Per agent run; the whole process tree is killed on timeout |
| `test_timeout_minutes` | `30` | Per test command |
| `default_provider` | `claude` | Used when neither `--provider` nor `provider_order` is set |
| `provider_order` | `[]` | Tools in order of preference, e.g. `["claude", "codex", "gemini"]` |
| `review` | `{"tiers": [], "dir": "docs/specs/reviews"}` | Tiers reviewed by a second tool, and where reports go |
| `git` | `{"commit": true, "init_if_missing": true, "commit_blocked": true, "co_authored_by": null}` | Orchestrator commits (see [Git commits](#git-commits)) |
| `exclude_dirs` | build outputs, `node_modules`, `.git`... | Never scanned for tests or changed files |
| `test_integrity` | enabled | `enabled`, `file_pattern` (test file name regex; default covers JS/TS, Java, Kotlin, Python) |
| `protected_paths` | `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `orchestrator.json`, `tools` | Files or folders an agent must not change. `SPEC.md` and `PLAN.md` are deliberately not protected so they can evolve |
| `append_only_paths` | `docs/specs/DECISIONS.md` | Files an agent may only append to |
| `max_retry_context_chars` | `8000` | Size limit of the failure output passed to a retry |
| `providers` | claude, codex, gemini | See below |

Test commands accept a string, a list of strings (all must pass), or a per-OS
object:

```json
"unit_test_command": {
  "windows": ["mvnw.cmd -q -B test", "cd frontend && npx ng test --watch=false"],
  "posix": ["./mvnw -q -B test", "cd frontend && npx ng test --watch=false"]
}
```

### Providers

Each provider has:

- `command`: the command template. `{model}` is replaced; the element
  `"{effort_args}"` expands to `effort_args[<effort>]`. `{prompt}` is replaced
  by the prompt only when `stdin_prompt` is false.
- `stdin_prompt`: send the prompt on stdin (default `true` for the three
  built-in tools: `claude -p`, `codex exec -`, and `gemini -p` with a fixed
  pointer to stdin).
- `effort_args`: extra arguments per effort level (`low`, `medium`, `high`, `max`).
- `usage_limit_patterns`: regexes matched against the last 30 lines of a failed
  run to detect an exhausted quota. If your CLI prints a quota message that is
  not recognised, add a pattern here.

Gemini runs with `--skip-trust`: without it, the CLI refuses to work unattended in
a folder you have not marked as trusted (exit code 55). It trusts that folder only
for the run, so use the orchestrator only on projects you trust.

CLIs change their flags over time: if a tool rejects a flag, fix its `command`
in `orchestrator.json` without touching the script.

### Windows note

npm-installed CLIs (`codex.cmd`, `gemini.cmd`) run through `cmd.exe`, which
cuts a command-line argument at the first line break and interprets `&`, `|`
and `>` in it. That is why prompts go on stdin. The orchestrator refuses to
start if a provider would pass the prompt as an argument to a `.cmd`/`.bat`
launcher.

## Plan format

The model matrix is one YAML block; each subtask is another one, under a
heading that contains its id:

````markdown
```yaml
model_matrix:
  T1:
    claude-code: <model>
    codex: <model>
    gemini: <model>
  T2:
    ...
```

### P1.S2 — Steering model
```yaml
id: P1.S2
requirements: [FR-3]
depends_on: [P1.S1]
tier: T2
effort: medium
review: true        # optional
models:             # optional override of the matrix
  codex: <model>
```
````

- `depends_on` can be inline (`[A, B]`) or a block list (`- A`).
- `effort` must be `low`, `medium`, `high` or `max`.
- A subtask's model for a tool is its `models` override if present, else the
  matrix entry for its tier.
- `tier` (`T1` strongest) also picks the model used for gate fixes.
- Plans written before the model matrix existed (a full `models` block in every
  subtask) still work.

The progress file needs a table with `ID` and `Status` columns (and optionally
`Notes`); a phase table with `Phase`, `Status` and a `Done / Total` column is
kept up to date automatically.

## Testing the orchestrator itself

From the skill's `scripts` folder:

```powershell
python -m unittest test_orchestrate
```

The suite includes end-to-end runs of the real loop against fake agent CLIs:
quota hand-over between tools, reviews, gates, protected files and test
integrity.
