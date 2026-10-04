# Contributing to Snipster

Thanks for your interest! Snipster is a small project with firm habits. They keep it reliable enough to run unattended, so please read this before opening a pull request.

## Ground rules
- **Open an issue first** for anything bigger than a small fix, so we can agree on the approach.
- **Keep it simple.** Build only what the task needs: no speculative options or abstractions. Delete before you add.
- **Tests first** for pure logic, then the code. Behaviour over internals; fixtures over mocks.
- **Size limits:** files ≤ 300 lines, functions ≤ 50 lines, at most 4 parameters.
- **No new dependencies** without discussing them first.
- **Validate external data** (worker output, Claude output, YouTube responses, files) with Zod at the boundary.
- **Never call the real Claude CLI or YouTube API from tests.** Replay recorded fixtures (`fixtures/llm`, `fixtures/youtube`).
- **Never process or post from a source that isn't allowed.**

The full set of conventions is in [CLAUDE.md](CLAUDE.md) and [docs/architecture.md](docs/architecture.md).

## Development
```bash
mise install && pnpm install && uv sync --directory worker
pnpm check           # the full gate: lint, types, tests, unused code, Python checks
pnpm check:fast      # a quick gate on changed files
pnpm fix             # format and auto-fix
```
`pnpm check` must pass before a pull request is merged. CI runs the same gate, plus a secret scan.

## Pull requests
- One focused change per pull request (aim for under 400 changed lines).
- Commit messages are one line, `type: summary`, at most 50 characters (`feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`).
- Update [docs/PROGRESS.md](docs/PROGRESS.md) when you finish a task. Real design decisions get an ADR in [docs/decisions](docs/decisions).
- If you change a Claude prompt, include the eval result (`pnpm eval`).

## License
By contributing, you agree that your contributions are licensed under the [AGPL-3.0](LICENSE).
