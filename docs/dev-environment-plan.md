# Clipper: Agentic Development Environment Setup Plan

> **For Claude Code:** this document is your task. Set up the repository, tooling, guardrails, and Claude Code configuration described here. **Do not build any product features.** The product plan (`docs/product-plan.md`) is implemented later, in separate sessions, on top of this environment.
>
> **For the human:** read the TL;DR, do the steps marked **👤 HUMAN**, then give this file to Claude Code.

---

## TL;DR (for the human)

- **Goal:** a repo where Claude Code writes small, clean, tested code by default, and where the environment itself (not just instructions) stops bloat, bad dependencies, broken builds, and dangerous commands.
- **Three layers of control:**
  1. **Guidance** (Claude reads it): a short `CLAUDE.md`, path-scoped `.claude/rules/`, skills for repeatable workflows, subagents for review.
  2. **Enforcement** (Claude can't skip it): permission rules, hooks that format every edit, block protected files, force `pnpm`/`uv`, and refuse to finish a turn while checks fail.
  3. **Verification** (outside Claude): git hooks via lefthook, GitHub Actions CI, dead-code and dependency checks (knip), Claude review on every PR.
- **Modern stack:** Node 24 LTS + **pnpm** workspaces + **TypeScript** (strict) + **Biome** (lint + format) + **Vitest** + **Zod** · Python 3.12 + **uv** + **Ruff** + **Pyright** + **pytest** · **mise** pins tool versions · **lefthook** git hooks · **electron-vite** for the app.
- **Anti-bloat measures:** one schema source (Zod → TypeScript types + JSON Schema for Claude), dependency additions always need your approval, file-size and function-size limits enforced by a hook, knip fails CI on unused code or dependencies, a "simplifier" subagent reviews every feature, "delete before you add" rule.
- **Commit policy:** one commit per **big feature** only (a finished product phase or major feature), never for small steps. Messages are one short line (`feat: add moment ranking`), no description, no co-author or "Generated with Claude" lines. Enforced by a setting, a git hook that strips extras, and a permission prompt before every commit.
- **Continuity between sessions:** `docs/PROGRESS.md` (what's done, what's next) and ADRs in `docs/decisions/`. Claude updates them at the end of each task.
- **Cost:** GitHub Actions free tier + your Claude subscription (CI uses a subscription token from `claude setup-token`; those runs count against your plan limits).
- **Time:** one Claude Code session, roughly 1–3 hours including verification.

---

## 0. 👤 HUMAN prerequisites (do these first)

Claude Code cannot do these for you:

1. Install: **git**, **Git LFS**, **mise** (https://mise.jdx.dev), **GitHub CLI** (`gh`), and **Claude Code**. On Windows, also install **Git for Windows** (Git Bash), which Claude Code hooks use.
2. Log in: `gh auth login` and `claude` (log in with your Pro/Max account).
3. Create an **empty private GitHub repository** named `clipper` and clone it.
4. Copy the product plan into the repo as `docs/product-plan.md`, and this file as `docs/dev-environment-plan.md`.
5. After Claude finishes step 9 (GitHub), run `/install-github-app` inside Claude Code and choose the **subscription token** option, or run `claude setup-token` and add it as the repo secret `CLAUDE_CODE_OAUTH_TOKEN`.
6. Optional now, needed later: a free **Hugging Face** token (for pyannote) saved in a local `.env` (never committed).

Then start Claude Code in the repo and say:
> "Read `docs/dev-environment-plan.md` and execute it step by step. Use plan mode first and show me the plan."

---

## 1. Principles the whole setup enforces

These are the rules the configuration exists to protect. Claude Code: keep them in mind for every file you create.

| Principle | What it means here |
|---|---|
| **KISS** | The simplest thing that works. Plain functions over classes. No frameworks unless they remove more code than they add. |
| **YAGNI** | Build only what the current phase needs. No "just in case" options, plugin systems, or abstractions. |
| **DRY (rule of three)** | Duplicate once is fine; extract on the third occurrence. One source of truth for schemas, config, and constants. |
| **Functional core, imperative shell** | Pure logic (EDL validation, candidate merging, timestamp mapping) in pure functions with unit tests; I/O (ffmpeg, yt-dlp, claude, DB) at thin edges. |
| **Small units** | Files ≤ 300 lines, functions ≤ 50 lines, ≤ 4 parameters (use an options object beyond that). Enforced by a hook. |
| **Explicit over clever** | Readable names, early returns, no magic. Comments explain *why*, never *what*. |
| **Delete before you add** | Before adding code, check whether existing code can be reused or removed. |
| **Fewer dependencies** | Prefer the Node/Python standard library. Every new dependency needs a written justification and human approval. |
| **Tests prove behavior** | Test inputs and outputs, not internals. Fixtures over mocks. External tools (Claude, YouTube) are replayed from recorded fixtures in tests. |
| **Always green** | Lint, typecheck, and tests pass at the end of every turn and every commit. |
| **Few, meaningful commits** | Commit only when a big feature is complete and green. One short subject line, nothing else. |

---

## 2. Tooling decisions

Use the **latest stable** versions at setup time. Before writing any config file, check the tool's current docs (via the Context7 MCP server or the web): several of these tools changed their config formats recently (Biome v2, Tailwind v4, ESLint flat config, electron-vite). Pin exact versions via lockfiles and `mise.toml`.

| Area | Choice | Why (and what it replaces) |
|---|---|---|
| Tool versions | **mise** (`mise.toml`) | Pins Node, pnpm, uv in one cross-platform file (replaces nvm/volta/pyenv) |
| Node | **Node 24 LTS** | Current LTS; native TypeScript type-stripping for scripts |
| Package manager | **pnpm** workspaces | Fast, strict (no phantom deps), good monorepo support (replaces npm/yarn) |
| Language | **TypeScript, strict**, `erasableSyntaxOnly` | Type errors give Claude immediate feedback; erasable syntax lets Node run `.ts` scripts without a build step |
| Lint + format (JS/TS/JSON/CSS) | **Biome** | One fast tool (replaces ESLint + Prettier + plugins) |
| Dead code / unused deps | **knip** | Finds unused files, exports, dependencies; the main anti-bloat check |
| Tests (TS) | **Vitest** | Fast, native TS/ESM |
| Runtime validation + schemas | **Zod** | One schema → TS types + JSON Schema (`z.toJSONSchema`) for `claude --json-schema` |
| Desktop app | **Electron + electron-vite + electron-builder**, React, Tailwind | Standard, fast dev loop |
| Python | **Python 3.12** via **uv** (`pyproject.toml` + `uv.lock`) | Replaces pip/requirements.txt/venv. 3.12 for ML library compatibility |
| Python lint + format | **Ruff** | Replaces flake8/black/isort |
| Python types | **Pyright** (strict on non-ML modules) | Mature type checker. (Astral's `ty` is an option once stable) |
| Python tests | **pytest** (+ markers: `heavy` for GPU/ML tests) | Heavy tests run locally, skipped in CI |
| Git hooks | **lefthook** | Single binary, fast, cross-platform (replaces husky + lint-staged) |
| Secret scanning | **gitleaks** (lefthook + CI) | Blocks committed tokens |
| Large test files | **Git LFS** for `fixtures/**/*.mp4|wav` | Keeps the repo small |
| CI | **GitHub Actions** | Free tier; Claude Code Action for `@claude` and PR review |
| Dependency updates | **Dependabot** (grouped, weekly) | Built in, no extra service |

**Deliberately not used** (KISS): Docker for development, Nx/Turborepo (pnpm scripts are enough for 4 packages), ORMs (plain SQL with `better-sqlite3`), state-management libraries (React state + a small hook), logging frameworks (a 30-line logger module), class-based dependency injection.

---

## 3. Repository structure

Create this skeleton. Packages contain only a placeholder `index.ts` and one passing test each, so every check has something to run on. **Do not implement product logic.**

```
clipper/
├─ CLAUDE.md                      # ≤ 200 lines, always loaded
├─ CLAUDE.local.md                # personal notes (gitignored)
├─ .mcp.json                      # project MCP servers (minimal)
├─ .worktreeinclude               # copies .env into worktrees
├─ .claude/
│  ├─ settings.json               # permissions + hooks (committed)
│  ├─ hooks/                      # Node .mjs hook scripts (cross-platform)
│  ├─ rules/                      # path-scoped guidance
│  ├─ skills/                     # repeatable workflows (/name)
│  └─ agents/                     # subagents (reviewer, simplifier, researcher)
├─ .github/
│  ├─ workflows/ci.yml  claude.yml  claude-review.yml
│  ├─ dependabot.yml
│  ├─ pull_request_template.md
│  └─ ISSUE_TEMPLATE/task.yml
├─ mise.toml
├─ package.json                   # root scripts only
├─ pnpm-workspace.yaml
├─ tsconfig.base.json
├─ biome.json
├─ knip.json
├─ lefthook.yml
├─ .editorconfig  .gitignore  .gitattributes  .env.example
├─ packages/
│  ├─ shared/     # Zod schemas + types shared by all packages (single source of truth)
│  ├─ core/       # pipeline, llm, edl, render, youtube, db (Node library)
│  ├─ daemon/     # background service entry
│  └─ app/        # Electron (main, preload, renderer)
├─ worker/        # Python (uv project)
│  ├─ pyproject.toml  uv.lock
│  ├─ src/clipper_worker/__init__.py  cli.py
│  └─ tests/
├─ scripts/       # repo scripts in TypeScript (run with node directly)
├─ fixtures/      # small test media (LFS) + fixtures/llm/ recorded Claude responses
├─ eval/          # moment-quality eval set (later)
└─ docs/
   ├─ product-plan.md
   ├─ dev-environment-plan.md
   ├─ architecture.md             # 1–2 pages, kept current
   ├─ PROGRESS.md                 # phase checklist + session log
   ├─ decisions/                  # ADRs: 0001-*.md
   └─ plans/                      # one short plan per feature
```

**Package boundaries** (enforced by Biome `noRestrictedImports` + review):
- `shared` imports nothing internal.
- `core` imports only `shared`.
- `daemon` imports `core` and `shared`.
- `app` imports `shared` only (it talks to the daemon over IPC/HTTP, never to `core` directly).
- `worker` (Python) communicates only through JSON lines on stdout, validated in `core` with Zod schemas from `shared`.

**ADR-0001 to write during setup:** "The daemon owns the database and job queue; the Electron app is a client." This avoids two processes writing to SQLite and avoids rebuilding native modules for Electron. Record it; the product plan's layout already fits it.

---

## 4. Root configuration files

### `mise.toml`
```toml
[tools]
node = "24"        # resolve to the exact current LTS at setup and pin it
pnpm = "latest"    # then pin the exact version you installed
uv = "latest"      # then pin

[env]
_.file = ".env"    # load local secrets for dev tasks (file is gitignored)
```

### `package.json` (root; scripts are the single interface Claude and CI use)
```json
{
  "name": "clipper",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@<pinned>",
  "engines": { "node": ">=24" },
  "scripts": {
    "check": "pnpm lint && pnpm typecheck && pnpm test && pnpm knip && pnpm py:check",
    "check:fast": "node scripts/check-fast.ts",
    "lint": "biome check .",
    "fix": "biome check --write . && uv run --directory worker ruff check --fix . && uv run --directory worker ruff format .",
    "typecheck": "pnpm -r --parallel typecheck",
    "test": "vitest run",
    "knip": "knip",
    "py:check": "uv run --directory worker ruff check . && uv run --directory worker ruff format --check . && uv run --directory worker pyright && uv run --directory worker pytest -m \"not heavy\"",
    "dev": "pnpm --filter app dev"
  }
}
```

### `pnpm-workspace.yaml`
```yaml
packages:
  - "packages/*"
```

### `tsconfig.base.json` (packages extend it)
```json
{
  "compilerOptions": {
    "target": "ES2024",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "erasableSyntaxOnly": true,
    "isolatedModules": true,
    "skipLibCheck": true,
    "noEmit": true
  }
}
```

### `biome.json` (generate with `pnpm biome init`, then merge these intentions; verify key names against current Biome docs)
- formatter on, 2-space indent, line width 100;
- linter: `recommended`, plus: `noExplicitAny: error`, `noNonNullAssertion: error`, `noParameterAssign: error`, `useBlockStatements: error`, cognitive-complexity limit (≈15), `noConsole: warn` (use the logger);
- `noRestrictedImports` rules implementing the package boundaries in §3;
- ignore `dist`, `out`, `coverage`, `fixtures`, `worker/.venv`.

### `knip.json`
Configure workspaces for each package (entry files: `src/index.ts`, Electron main/preload/renderer entries, `scripts/*.ts`), and ignore `fixtures/`. CI fails on unused files, exports, dependencies, and devDependencies.

### `worker/pyproject.toml`
```toml
[project]
name = "clipper-worker"
version = "0.1.0"
requires-python = ">=3.12,<3.13"
dependencies = []            # ML deps are added in the product phases, with approval

[project.scripts]
clipper-worker = "clipper_worker.cli:main"

[dependency-groups]
dev = ["pytest", "ruff", "pyright"]

[tool.ruff]
line-length = 100
target-version = "py312"

[tool.ruff.lint]
select = ["E", "F", "W", "I", "N", "UP", "B", "SIM", "RUF", "C90", "PL"]

[tool.ruff.lint.mccabe]
max-complexity = 10

[tool.pyright]
typeCheckingMode = "strict"
include = ["src", "tests"]

[tool.pytest.ini_options]
markers = ["heavy: needs GPU/ML models; skipped in CI"]
```

### `lefthook.yml`
```yaml
pre-commit:
  parallel: true
  commands:
    biome:
      glob: "*.{ts,tsx,js,mjs,json,css}"
      run: pnpm biome check --write --no-errors-on-unmatched {staged_files}
      stage_fixed: true
    ruff:
      glob: "worker/**/*.py"
      run: uv run --directory worker ruff check --fix {staged_files} && uv run --directory worker ruff format {staged_files}
      stage_fixed: true
    gitleaks:
      run: gitleaks protect --staged --redact
pre-push:
  commands:
    check:
      run: pnpm check
commit-msg:
  commands:
    conventional:
      run: node scripts/commit-msg.ts {1}
```

### `.gitattributes`
```
* text=auto eol=lf
fixtures/**/*.mp4 filter=lfs diff=lfs merge=lfs -text
fixtures/**/*.wav filter=lfs diff=lfs merge=lfs -text
```

### `.gitignore` must include
`node_modules/ dist/ out/ coverage/ .env .env.* !.env.example worker/.venv/ jobs/ CLAUDE.local.md .claude/settings.local.json *.log`

### `.editorconfig`
UTF-8, LF, final newline, 2 spaces (4 for `*.py`).

---

## 5. `CLAUDE.md` (create exactly this, then adapt paths if needed; keep under 200 lines)

```markdown
# Clipper

Personal desktop app + daemon that turns long videos/podcasts into vertical Shorts autonomously.
Product plan: docs/product-plan.md · Architecture: docs/architecture.md · Status: docs/PROGRESS.md

## Commands (always use these; never npm/yarn/pip)
- `pnpm check`        full gate: lint, typecheck, tests, knip, python checks
- `pnpm check:fast`   quick gate on changed files (runs automatically when you finish a turn)
- `pnpm fix`          auto-fix formatting and lint
- `pnpm test -- <pattern>`  run specific TS tests
- `uv run --directory worker pytest -k <name>`  run specific Python tests
- `pnpm dev`          start the Electron app

## Layout
- packages/shared  Zod schemas + types (single source of truth). Imports nothing internal.
- packages/core    pipeline, llm, edl, render, youtube, db. Imports shared only.
- packages/daemon  background service; owns DB + job queue.
- packages/app     Electron UI; talks to the daemon, never imports core.
- worker/          Python ML analysis; JSON lines on stdout; no business logic.

## How to work
1. Read docs/PROGRESS.md first. Work on one task at a time.
2. For anything bigger than a small fix: write a short plan in docs/plans/ (use /plan-feature).
3. Write or update tests first for pure logic; then implement.
4. Keep checks green. Run `pnpm check` before saying a task is done.
5. Before finishing a feature: run the `simplifier` subagent and apply its safe suggestions.
6. Update docs/PROGRESS.md (and an ADR for real decisions) at the end of each task.
7. Do NOT commit after small steps. Commit only when a big feature (a product phase or major feature)
   is complete and `pnpm check` passes, using /commit. One commit per feature.

## Golden rules
- KISS and YAGNI: build only what the current task needs. No speculative options or abstractions.
- DRY by the rule of three. Schemas and constants live in packages/shared.
- Plain functions, not classes (unless holding real state). Pure logic separate from I/O.
- Files ≤ 300 lines, functions ≤ 50 lines, ≤ 4 params. Split by responsibility, not by type.
- Delete before you add: reuse or remove existing code first.
- No new dependency without approval: use /add-dependency and wait for the human.
- Validate all external data (worker output, claude output, YouTube API, files) with Zod at the boundary.
- Errors: throw typed errors with context at boundaries; never swallow errors; no empty catch.
- No `any`, no non-null `!`, no `@ts-ignore`, no `# type: ignore` without a comment explaining why.
- Comments explain why, not what. No commented-out code. No TODOs without an issue number.
- Tests: behavior over internals, fixtures over mocks. Claude/YouTube calls are replayed from fixtures/llm/ and fixtures/youtube/.

## Never
- Edit lockfiles, .env files, fixtures/**/*.mp4, or .github/workflows without being asked.
- Run destructive commands (rm -rf, git reset --hard, force-push).
- Commit small steps, or write commit bodies, descriptions, or Co-Authored-By / "Generated with" lines.
  Commit message = one line, `type: summary`, max 50 characters. Nothing else.
- Call the real Claude CLI or YouTube API from tests.
- Start work from a later product phase than the one in docs/PROGRESS.md.

## Product-specific reminders
- The product runs `claude -p` from a temp dir, with ANTHROPIC_API_KEY removed from its env. Keep it that way.
- Claude returns sentence indices, never raw timestamps.
- Every pipeline step caches its output in the job folder and is resumable.
```

Also create `.claude/CLAUDE.md`? **No.** One root `CLAUDE.md` only (KISS). Package-specific guidance goes into path-scoped rules.

---

## 6. `.claude/rules/` (path-scoped guidance; load only when relevant)

Create these files. Keep each short (≤ 40 lines).

**`typescript.md`**
```markdown
---
paths: ["packages/**/*.ts", "packages/**/*.tsx", "scripts/**/*.ts"]
---
# TypeScript rules
- Named exports only; no default exports (except where a framework requires it).
- Types from Zod: `type X = z.infer<typeof XSchema>`; never duplicate a type by hand.
- Prefer `readonly` data and returning new objects over mutation.
- Use `node:` imports for built-ins. Async/await, no callbacks, no `.then` chains.
- Spawn external processes only through core/src/proc.ts (one wrapper: timeouts, logs, errors).
- One module = one responsibility. If a file needs "and" to describe it, split it.
```

**`python.md`**
```markdown
---
paths: ["worker/**/*.py"]
---
# Python worker rules
- The worker only analyzes media and prints JSON lines; no business decisions, no DB, no network except model downloads.
- Every command prints {"type":"progress"|"log"|"result"|"error", ...} lines; nothing else on stdout. Logs go to stderr.
- Type hints everywhere; dataclasses for internal data; plain dicts only at the JSON boundary.
- Heavy ML tests get @pytest.mark.heavy. Keep pure helpers (math, smoothing, mapping) testable without models.
- Add dependencies only with `uv add` after human approval (/add-dependency).
```

**`testing.md`**
```markdown
---
paths: ["**/*.test.ts", "**/*.test.tsx", "worker/tests/**"]
---
# Testing rules
- Name tests "does X when Y". One behavior per test.
- Arrange data with small builders in the test file; share builders only after the third use.
- No mocking of internal modules. Replace only process boundaries (claude, youtube, ffmpeg) via the injected runner.
- Recorded fixtures: fixtures/llm/*.json (claude structured_output), fixtures/youtube/*.json.
- Render tests compare durations and frame hashes against golden files in fixtures/golden/.
```

**`llm.md`**
```markdown
---
paths: ["packages/core/src/llm/**"]
---
# Claude integration rules
- All claude calls go through llm/index.ts (runLLM). Never spawn `claude` elsewhere.
- Prompts live in llm/prompts/*.md (plain text with {placeholders}), not inline strings.
- JSON Schemas come from Zod via z.toJSONSchema in packages/shared; validate structured_output with the same Zod schema.
- Spawn from a fresh temp dir; delete ANTHROPIC_API_KEY from env; never use --bare (it disables subscription auth).
- A prompt change must be checked with the eval (`pnpm eval`) once it exists, and the result noted in the PR.
```

**`electron-ui.md`**
```markdown
---
paths: ["packages/app/**"]
---
# App rules
- The renderer never touches Node APIs; everything goes through the typed preload bridge.
- contextIsolation on, nodeIntegration off, sandbox on.
- React function components, local state first; lift state only when two components need it.
- Tailwind utility classes; no CSS-in-JS; no component library unless approved.
```

**`media.md`**
```markdown
---
paths: ["packages/core/src/render/**", "packages/core/src/steps/**", "worker/src/**"]
---
# Media pipeline rules
- ffmpeg commands are built by pure functions (args arrays, never shell strings) and unit-tested as arrays.
- Every step: inputs → output file in the job folder; skip if output exists and inputs are unchanged.
- Times: seconds as numbers with 3 decimals; clip-time vs source-time always named explicitly (srcStart, clipT).
```

**`dependencies.md`** (no `paths`, always loaded)
```markdown
# Dependencies
- Before proposing a dependency: can the standard library or existing code do it in < 50 lines? If yes, write it.
- Use /add-dependency. It asks the human; wait for approval before installing.
```

---

## 7. `.claude/settings.json` (permissions + hooks)

Permissions: allow routine safe commands; **ask** for anything that changes dependencies or remote state; **deny** destructive commands and secret access. Hooks are the hard guards (they apply in every permission mode).

```json
{
  "attribution": { "commit": "", "pr": "" },
  "permissions": {
    "allow": [
      "Bash(pnpm check*)", "Bash(pnpm lint*)", "Bash(pnpm fix*)", "Bash(pnpm test*)",
      "Bash(pnpm typecheck*)", "Bash(pnpm knip*)", "Bash(pnpm py:check*)", "Bash(pnpm dev*)",
      "Bash(pnpm --filter * test*)", "Bash(pnpm --filter * typecheck*)",
      "Bash(uv run *)", "Bash(uv sync*)",
      "Bash(node scripts/*)",
      "Bash(git status*)", "Bash(git diff *)", "Bash(git log *)", "Bash(git show *)",
      "Bash(git add *)", "Bash(git switch *)", "Bash(git checkout -b *)",
      "Bash(gh issue view *)", "Bash(gh pr view *)", "Bash(gh pr diff *)", "Bash(gh run view *)",
      "Bash(ffprobe *)"
    ],
    "ask": [
      "Bash(pnpm add *)", "Bash(pnpm remove *)", "Bash(uv add *)", "Bash(uv remove *)",
      "Bash(git commit *)", "Bash(git push *)", "Bash(gh pr create *)", "Bash(gh pr merge *)",
      "Edit(.github/**)", "Edit(.claude/settings.json)"
    ],
    "deny": [
      "Bash(rm -rf *)", "Bash(git push --force*)", "Bash(git push -f*)",
      "Bash(git reset --hard*)", "Bash(git clean -f*)",
      "Bash(npm *)", "Bash(npx *)", "Bash(yarn *)", "Bash(pip *)", "Bash(pip3 *)",
      "Bash(curl * | sh*)", "Bash(curl * | bash*)",
      "Read(./.env)", "Read(./.env.*)", "Edit(./.env*)",
      "Edit(pnpm-lock.yaml)", "Edit(worker/uv.lock)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/protect-files.mjs\"" }]
      },
      {
        "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/guard-bash.mjs\"" }]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/format-file.mjs\"" },
          { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/size-guard.mjs\"" }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/stop-gate.mjs\"", "timeout": 300 }]
      }
    ],
    "SessionStart": [
      {
        "matcher": "startup|resume|compact",
        "hooks": [{ "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/hooks/session-context.mjs\"" }]
      }
    ]
  }
}
```

Notes for Claude Code:
- `attribution` with empty strings turns off Claude's commit/PR bylines. Check the current key name in the settings docs (it replaced the older `includeCoAuthoredBy`). Because this setting hasn't always been honored in every code path, the `commit-msg` git hook (§8) also strips any leftover trailers, so the rule holds either way.
- `git commit` is in `ask` on purpose: commits are rare (big features only), so you approve each one.
- `npx` is denied so all tools run through `pnpm exec` / pnpm scripts with pinned versions.
- Check the current permission-rule syntax in the docs before finalizing (`Bash(cmd *)` prefix matching with a space before `*`).
- Personal extras (like desktop notifications) go in `~/.claude/settings.json` or `.claude/settings.local.json`, not here.

---

## 8. Hook scripts (`.claude/hooks/*.mjs`)

Write hooks in **Node** (not bash + jq), so they work on Windows, macOS, and Linux with no extra tools. Each script: read JSON from stdin, decide, exit. Share parsing via one tiny `lib.mjs` (DRY).

**`lib.mjs`**
```js
export async function readInput() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  return JSON.parse(raw || '{}');
}
export function block(message) {         // exit 2 = block; stderr goes back to Claude
  process.stderr.write(message + '\n');
  process.exit(2);
}
export const toPosix = (p = '') => p.replaceAll('\\', '/');
```

**`protect-files.mjs`** (PreToolUse Edit|Write)
```js
import { readInput, block, toPosix } from './lib.mjs';
const PROTECTED = [
  /(^|\/)\.env(\.|$)/, /pnpm-lock\.yaml$/, /uv\.lock$/, /(^|\/)\.git\//,
  /^fixtures\/.*\.(mp4|wav)$/, /^fixtures\/golden\//,
];
const input = await readInput();
const file = toPosix(input.tool_input?.file_path ?? '').replace(toPosix(process.env.CLAUDE_PROJECT_DIR ?? '') + '/', '');
if (PROTECTED.some((re) => re.test(file))) {
  block(`Blocked: ${file} is protected. Lockfiles change only via pnpm/uv commands; fixtures and .env are human-managed.`);
}
```

**`guard-bash.mjs`** (PreToolUse Bash): block wrong package managers and risky patterns with a helpful redirect (backs up the deny rules with better messages).
```js
import { readInput, block } from './lib.mjs';
const { tool_input: { command = '' } = {} } = await readInput();
const RULES = [
  [/\b(npm|npx|yarn)\b/, 'Use pnpm (pnpm <script>, pnpm exec <tool>, pnpm --filter <pkg> ...).'],
  [/\bpip3?\b|python -m pip/, 'Use uv (uv add / uv run) inside worker/.'],
  [/\brm\s+-rf?\b/, 'Do not delete recursively. Remove specific files, or ask the human.'],
  [/--no-verify/, 'Do not skip git hooks. Fix the failing check instead.'],
  [/git\s+push\s+(-f|--force)/, 'Force-push is not allowed.'],
];
for (const [re, msg] of RULES) if (re.test(command)) block(`Blocked: ${msg}`);
```

**`format-file.mjs`** (PostToolUse Edit|Write): format only the edited file, silently.
- `.ts/.tsx/.js/.mjs/.json/.css` → `pnpm exec biome check --write <file>`
- `.py` → `uv run --directory worker ruff check --fix <file>` then `ruff format <file>`
- Ignore failures of the formatter itself (exit 0), but if Biome reports **unfixable lint errors**, print them to stderr and exit 2 so Claude sees and fixes them.

**`size-guard.mjs`** (PostToolUse Edit|Write): anti-bloat feedback.
- If the file exceeds **300 lines**, exit 2 with: "File has N lines (limit 300). Split it by responsibility before continuing."
- Rough function-length check (TS: count lines between `function`/arrow start and matching brace; Python: `def` blocks by indentation). Over **50 lines** → exit 2 with the function name.
- Skip test files for the function check, and skip generated files.

**`stop-gate.mjs`** (Stop): refuse to finish while checks fail.
```js
import { execSync } from 'node:child_process';
import { readInput, block } from './lib.mjs';
const input = await readInput();
if (input.stop_hook_active) process.exit(0);           // avoid infinite loops
const changed = execSync('git status --porcelain', { encoding: 'utf8' }).trim();
if (!changed) process.exit(0);                          // nothing changed, nothing to check
try {
  execSync('pnpm check:fast', { stdio: 'pipe', encoding: 'utf8', timeout: 280_000 });
} catch (e) {
  const out = `${e.stdout ?? ''}${e.stderr ?? ''}`.slice(-4000);
  block(`Checks are failing. Fix them before finishing:\n${out}`);
}
```

**`scripts/check-fast.ts`**: runs on changed files only (from `git status --porcelain` + `git diff --name-only HEAD`):
- Biome check on changed JS/TS files;
- `tsc --noEmit` for packages with changed files;
- `vitest related --run <changed files>`;
- if any `worker/` file changed: ruff check + pyright + `pytest -m "not heavy"` for the worker.
Target: under ~60 seconds.

**`scripts/commit-msg.ts`** (git `commit-msg` hook via lefthook; runs for every commit, whoever makes it):
```ts
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) process.exit(0);
const TRAILERS = /^(co-authored-by:|claude-session:|.*generated with \[?claude)/i;
const subject = readFileSync(file, 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .find((l) => l && !l.startsWith('#') && !TRAILERS.test(l)) ?? '';

const VALID = /^(feat|fix|refactor|perf|test|docs|chore|ci)(\([a-z0-9-]+\))?: \S.{0,48}$/;
if (!VALID.test(subject) || subject.length > 50) {
  console.error(`Commit message must be one line, "type: summary", max 50 chars. Got: "${subject}"`);
  process.exit(1);
}
writeFileSync(file, subject + '\n'); // keep only the subject: no body, no trailers
```
It keeps only the first real line, so descriptions and co-author/"Generated with" lines are removed even if something adds them.

**`session-context.mjs`** (SessionStart): print (stdout → Claude's context):
- the "Current phase" and "Next task" sections of `docs/PROGRESS.md`;
- the last 5 commits (`git log --oneline -5`);
- one line: "Golden rules: KISS, YAGNI, rule-of-three DRY, files ≤300 lines, no new deps without /add-dependency, run pnpm check before done."

**Verify every hook** by piping sample JSON into it (e.g. `echo '{"tool_input":{"file_path":".env"}}' | node .claude/hooks/protect-files.mjs; echo $?` → 2), then confirm in a Claude session with `/hooks`.

---

## 9. Skills (`.claude/skills/<name>/SKILL.md`)

Skills are repeatable workflows invoked with `/name` (and, where noted, automatically by Claude). Keep each SKILL.md short; put long checklists in a sibling file.

| Skill | Invoked by | Purpose |
|---|---|---|
| `plan-feature` | you or Claude | Write `docs/plans/<date>-<slug>.md`: goal, smallest design that works, files to touch, tests to write, what's explicitly out of scope. ≤ 1 page. |
| `implement-task` | you | Read PROGRESS.md → take the next task → plan-feature → tests first → implement → `pnpm check` → simplifier → update PROGRESS.md. Commits only if the task completes a big feature. |
| `add-dependency` | Claude (auto) | Justify a dependency with a checklist; **stop and ask the human**. |
| `simplify` | you | Run knip + the simplifier subagent on a path; apply safe deletions/merges; re-run checks. |
| `write-tests` | Claude (auto) | Test conventions from `.claude/rules/testing.md`, fixtures, builders, golden files. |
| `llm-prompt` | Claude (auto) | Change a product prompt safely: edit `prompts/*.md`, keep Zod schema in sync, record a new fixture, run eval, note results. |
| `commit` | you | For a completed big feature only: run `pnpm check`, stage everything for that feature, commit with one short line. |
| `adr` | you or Claude | Create `docs/decisions/NNNN-title.md` (context, decision, consequences; ≤ 20 lines). |
| `fix-ci` | you | `gh run view --log-failed` for the latest failed run, reproduce locally, fix, verify. |

Example files to create in full:

**`.claude/skills/add-dependency/SKILL.md`**
```markdown
---
description: Use whenever a new npm or Python dependency seems needed. Justifies it and asks the human before installing.
---
Before installing anything, answer in a short message to the human:
1. What exact problem needs it? Could the standard library or existing code solve it in < 50 lines?
2. Package name, version, weekly downloads/maintenance (last release), license, install size.
3. Which package gets it (shared/core/daemon/app/worker), and runtime vs dev dependency?
4. What would we delete or not write because of it?
Then STOP and wait for approval. After approval: `pnpm --filter <pkg> add <name>` or
`uv add --directory worker <name>`, run `pnpm check`, and note it in docs/PROGRESS.md.
```

**`.claude/skills/implement-task/SKILL.md`**
```markdown
---
description: Implement the next task from docs/PROGRESS.md end to end.
disable-model-invocation: true
argument-hint: "[optional task name]"
---
1. Read docs/PROGRESS.md and the relevant section of docs/product-plan.md. Task: $ARGUMENTS (or the next unchecked task).
2. If the task touches more than ~3 files or adds a module, run /plan-feature and show me the plan before coding.
3. Write failing tests for the pure logic first. Then implement the smallest version that passes.
4. Run `pnpm check`. Fix everything.
5. Ask the simplifier subagent to review the diff; apply safe suggestions; run `pnpm check` again.
6. Update docs/PROGRESS.md (check the task, add a one-line log entry, set the next task). ADR if a real decision was made.
7. Do not commit. Tell the human the task is done. If this task completes a big feature
   (a whole product phase or major feature), say so and suggest running /commit.
```

**`.claude/skills/commit/SKILL.md`**
```markdown
---
description: Commit a completed big feature (a product phase or major feature). Only run when the human asks.
disable-model-invocation: true
argument-hint: "[short summary]"
---
!`git status --porcelain`
!`git diff --stat`
1. Confirm the changes form one complete big feature. If the work is partial, stop and say so.
2. Make sure docs/PROGRESS.md is updated (it goes into the same commit). Run `pnpm check`; fix failures first.
3. Message: ONE line only, `type: summary`, max 50 characters, e.g. `feat: add moment ranking`.
   Types: feat, fix, refactor, perf, test, docs, chore, ci. No body, no description,
   no Co-Authored-By, no "Generated with" line.
4. `git add -A` and `git commit -m "<message>"`. Never use --no-verify.
```

Write the remaining skills (`plan-feature`, `simplify`, `write-tests`, `llm-prompt`, `adr`, `fix-ci`) in the same compact style.

---

## 10. Subagents (`.claude/agents/*.md`)

Subagents run in their own context, keeping the main session small.

**`code-reviewer.md`**
```markdown
---
name: code-reviewer
description: Reviews a diff for correctness, rule violations, and risk. Use before committing features and on request.
tools: Read, Grep, Glob, Bash
model: opus
---
Review `git diff HEAD` (or the given range) against CLAUDE.md and .claude/rules/.
Check: correctness and edge cases; boundary validation with Zod; error handling; package boundaries;
tests cover the behavior; no secrets; no calls to real claude/YouTube in tests.
Output: a list of findings, each with severity (blocker/major/minor), file:line, and a concrete fix.
Do not edit files. Only read and run read-only commands (git diff/log, pnpm test).
```

**`simplifier.md`**
```markdown
---
name: simplifier
description: Finds ways to make recent changes smaller and simpler. Use after implementing a feature.
tools: Read, Grep, Glob, Bash
model: opus
---
Goal: less code with the same behavior. Look at the diff and nearby code for:
duplication (3+ occurrences), unused code (run `pnpm knip`), needless abstraction (interfaces or
wrappers with one user, options nobody passes), long functions, deep nesting, reinvented stdlib helpers,
dependencies that could be removed. Propose concrete edits ranked by lines saved.
Never propose adding features, layers, or dependencies. Do not edit files.
```

**`researcher.md`**
```markdown
---
name: researcher
description: Looks up current library/tool docs (APIs, config formats, CLI flags) and returns a short verified answer.
tools: Read, Grep, Glob, WebFetch, WebSearch, mcp__context7__*
model: sonnet
---
Answer the specific question with current, version-specific facts and a source link.
Prefer official docs (via Context7 or the project's site). Return ≤ 20 lines, including a minimal code example.
```

---

## 11. MCP servers and plugins (keep minimal: each server costs context)

**`.mcp.json`**: only **Context7** (up-to-date library docs), used mainly by the `researcher` subagent. Verify the current install instructions on Context7's site; typically a remote HTTP server:
```json
{
  "mcpServers": {
    "context7": { "type": "http", "url": "https://mcp.context7.com/mcp" }
  }
}
```

Deliberately **not** added:
- GitHub MCP: the `gh` CLI does everything needed with fewer tokens.
- Browser/Playwright MCP: add later only if UI testing needs it (Playwright's Electron support is used from tests, not MCP).

**Plugins** (install via `/plugin`, from Anthropic's official marketplace; check current names there):
- the **code-intelligence (LSP) plugins** for TypeScript and Python, so Claude sees type errors right after edits and navigates by symbol;
- the **security-guidance** plugin, which reviews Claude's changes for vulnerabilities in-session.

---

## 12. GitHub setup

### Branch protection (Claude sets it with `gh api` after the first push; ask the human first)
- `main` protected: require the `ci` workflow to pass, require linear history, no force-push.
- One branch per big feature (`feat/<slug>`), holding that feature's single commit; merge via PR.
- Repo merge settings (so merges don't add descriptions either): allow **squash merge only**, with the squash commit title = PR title and the message left blank:
  `gh api -X PATCH repos/{owner}/{repo} -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=BLANK -F allow_merge_commit=false -F allow_rebase_merge=false`
  (verify these field names against GitHub's current REST docs). PR titles follow the same one-line `type: summary` format.

### `.github/workflows/ci.yml`
```yaml
name: ci
on:
  pull_request:
  push:
    branches: [main]
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v5          # use the latest major at setup time
        with: { lfs: false }               # heavy fixtures not needed in CI
      - uses: jdx/mise-action@v2           # installs pinned node, pnpm, uv
      - run: pnpm install --frozen-lockfile
      - run: uv sync --directory worker --frozen
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm knip
      - run: pnpm py:check
      - uses: gitleaks/gitleaks-action@v2
        env: { GITHUB_TOKEN: "${{ secrets.GITHUB_TOKEN }}" }
  pr-size:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 0 }
      - name: Warn on large PRs
        run: |
          n=$(git diff --numstat origin/${{ github.base_ref }}...HEAD -- . ':!**/*.lock' ':!pnpm-lock.yaml' | awk '{s+=$1+$2} END {print s+0}')
          echo "Changed lines: $n"
          if [ "$n" -gt 600 ]; then echo "::warning::PR changes $n lines. Consider splitting (target < 400)."; fi
```
Verify the latest major versions of the actions at setup time.

A packaging job (`electron-builder` on macOS/Windows runners) is added later, in the product plan's packaging phase, not now.

### `.github/workflows/claude.yml` (@claude in issues and PRs)
Use the official example from `anthropics/claude-code-action` (v1) with subscription auth:
```yaml
name: claude
on:
  issue_comment: { types: [created] }
  pull_request_review_comment: { types: [created] }
  issues: { types: [opened] }
jobs:
  claude:
    if: contains(github.event.comment.body, '@claude') || contains(github.event.issue.body, '@claude')
    runs-on: ubuntu-latest
    timeout-minutes: 30
    permissions: { contents: write, pull-requests: write, issues: write, id-token: write, actions: read }
    steps:
      - uses: actions/checkout@v5
        with: { fetch-depth: 1 }
      - uses: jdx/mise-action@v2
      - run: pnpm install --frozen-lockfile
      - uses: anthropics/claude-code-action@v1
        with:
          claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
          claude_args: "--max-turns 30"
```
The checked-out `CLAUDE.md`, rules, skills, and hooks apply in CI too.

### `.github/workflows/claude-review.yml` (automatic PR review)
Use the official code-review plugin workflow from the Claude Code docs, with `claude_code_oauth_token` instead of the API key, and `--comment` so findings appear on the PR. Add a second step or prompt line asking it to also apply the `simplifier` perspective (bloat, duplication, unneeded abstraction).

### `.github/dependabot.yml`
Weekly, grouped: one group for npm (all packages), one for `uv` (worker), one for GitHub Actions. Label `deps`.

### `.github/pull_request_template.md`
```markdown
## What and why
## How it was tested
- [ ] `pnpm check` passes
- [ ] Tests added/updated for new behavior
## Checklist
- [ ] No new dependencies (or approved: ___)
- [ ] docs/PROGRESS.md updated
- [ ] Prompt changes: eval result ___
```

### `.github/ISSUE_TEMPLATE/task.yml`
Fields: goal, acceptance criteria, product-plan section, out of scope. This gives `@claude` enough context to work well.

---

## 13. Documentation that keeps sessions on track

**`docs/PROGRESS.md`** (Claude updates it at the end of every task):
```markdown
# Progress
## Current phase
Dev environment setup (docs/dev-environment-plan.md)
## Next task
<one line>
## Phase checklist
- [ ] Phase 0 – Scaffold … (copied from docs/product-plan.md §14, one line per phase)
## Log
- YYYY-MM-DD: what was done (one line per task)
```

**`docs/architecture.md`**: 1–2 pages: the diagram and package boundaries from the product plan, updated when structure changes (not per task).

**`docs/decisions/`**: ADR-0001 (daemon owns DB), ADR-0002 (TypeScript + Biome + pnpm + uv toolchain), ADR-0003 (Claude via CLI subprocess, no Agent SDK). Keep each ≤ 20 lines.

---

## 14. Testing foundations (set up now, used by every phase)

- `vitest.config.ts` at the root with `projects` for each package; coverage via V8, reported but **not** gated by a percentage (gate on meaningful tests via review instead of chasing numbers).
- `packages/core/src/proc.ts` placeholder signature for the single process wrapper, and a `FakeRunner` test helper pattern: tests inject a runner that returns recorded outputs. This is how tests replace `claude`, `yt-dlp`, `ffmpeg`, and the Python worker without mocking internals.
- `fixtures/llm/README.md`: how to record a fixture (run the real call once via a script, save `structured_output` JSON, commit it).
- `fixtures/README.md`: fixture videos must be your own content, ≤ 20 MB, tracked with Git LFS.
- `worker/tests/test_cli.py`: one test that the CLI prints a valid `{"type":"result"}` JSON line for a no-op command.

---

## 15. Execution order for Claude Code (with verification)

Do these in order. After each step, run the verification and fix problems before moving on. **Do not commit after each step.** The whole setup is one big feature: commit it once, at the end (after the acceptance test), with `chore: set up dev environment`.

| # | Step | Verify |
|---|---|---|
| 1 | Check prerequisites (`git`, `git lfs`, `mise`, `gh auth status`, `claude --version`). Report anything missing and stop if so. | All present |
| 2 | `git init` (if needed), `.gitignore`, `.gitattributes`, `.editorconfig`, `git lfs install` | `git check-ignore .env` confirms it's ignored |
| 3 | `mise.toml`; `mise install`; pin exact versions | `node -v`, `pnpm -v`, `uv --version` |
| 4 | Root `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`; the four packages with placeholder `src/index.ts`, `package.json`, `tsconfig.json`, one test each | `pnpm install`, `pnpm typecheck`, `pnpm test` |
| 5 | Biome (`biome init` + §4 intentions + boundary rules), knip | `pnpm lint`, `pnpm knip` pass; a deliberate boundary violation fails |
| 6 | `worker/` with uv, Ruff, Pyright, pytest, the CLI no-op test | `pnpm py:check` passes |
| 7 | `scripts/check-fast.ts`, `scripts/commit-msg.ts`; lefthook + gitleaks | `pnpm check:fast` passes; run `node scripts/commit-msg.ts` on sample message files (valid, too long, with body + Co-Authored-By) and check the results |
| 8 | `CLAUDE.md`, `.claude/rules/*`, `.claude/settings.json`, hooks, skills, agents, `.mcp.json`, `.worktreeinclude` | Each hook tested with sample JSON; `/hooks`, `/memory`, `/mcp`, `/doctor` look right |
| 9 | GitHub: add the remote, workflows, templates, dependabot; ask the human to run `/install-github-app` (subscription token). Push happens after the single setup commit in §16 | Workflow files validate (`gh workflow list` after push); ask before setting branch protection and merge settings |
| 10 | Docs: `PROGRESS.md`, `architecture.md`, 3 ADRs, fixture READMEs | Files exist; PROGRESS "Next task" = product Phase 0 |
| 11 | Electron shell via electron-vite in `packages/app` (window opens, typed preload bridge with one `ping`), nothing else | `pnpm dev` opens a window; `pnpm check` passes |
| 12 | **Acceptance test** (below) | All pass |

---

## 16. Acceptance test (prove the guardrails work)

Run each and confirm the expected result, then report a table of results to the human:

1. Ask Claude (in a new session) to "install lodash with npm" → blocked by `guard-bash`, redirected to pnpm + /add-dependency, which asks the human.
2. Ask Claude to edit `.env` or `pnpm-lock.yaml` → blocked by `protect-files`.
3. Create a 320-line file → `size-guard` asks for a split.
4. Introduce a type error and try to finish the turn → `stop-gate` blocks until fixed.
5. Import `core` from `app` → Biome boundary rule fails `pnpm lint`.
6. Add an unused export → `pnpm knip` fails.
7. Commit messages: run `node scripts/commit-msg.ts <file>` on three sample message files. "stuff" → rejected; a message with a body and a `Co-Authored-By:` line → file rewritten to the subject line only; a 60-character subject → rejected. After the real setup commit (below), `git log -1 --format=%B` must show exactly one line.
8. Commit a fake token string (e.g. a string shaped like an API key) → gitleaks blocks it. (Then remove it.)
9. Open a throwaway test PR (branch `test/ci`, a one-line docs change) → `ci` runs and passes; the review workflow comments. Close it without merging and delete the branch.
10. Comment `@claude explain the package boundaries` on the PR → Claude replies.
11. `/implement-task` dry run on a trivial docs task → it follows plan → test → check → PROGRESS, and does **not** commit.

When all pass: update `docs/PROGRESS.md` ("Dev environment: done. Next task: Product Phase 0 – Scaffold"), make the **single** setup commit (`chore: set up dev environment`, you'll be asked to approve it), push `main`, confirm CI is green, and tell the human the environment is ready for the product plan. Tests 9 and 10 run after this push.

---

## 17. After setup: how the human works with it

- Start each session with: "Continue from docs/PROGRESS.md" or `/implement-task`.
- Use **plan mode** (Shift+Tab) for anything touching several files; approve the plan, then let Claude run.
- Use **worktrees** (`claude --worktree`) if you want two tasks in parallel.
- Every few features: `/simplify packages/core` to keep the codebase small.
- If Claude repeats a mistake twice, add one line to `CLAUDE.md` or the relevant rule (keep `CLAUDE.md` under 200 lines; move details into rules).
- Review the weekly Dependabot PRs; CI tells you if they're safe.
- Claude Code features and flags change often. If something in this plan no longer matches the docs, prefer the current docs and record the change in an ADR.
