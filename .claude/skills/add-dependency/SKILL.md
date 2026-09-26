---
name: add-dependency
description: Use whenever a new npm or Python dependency seems needed. Justifies it and asks the human before installing.
---
Before installing anything, answer in a short message to the human:
1. What exact problem needs it? Could the standard library or existing code solve it in < 50 lines?
2. Package name, version, weekly downloads/maintenance (last release), license, install size.
3. Which package gets it (shared/core/daemon/app/worker), and runtime vs dev dependency?
4. What would we delete or not write because of it?
Then STOP and wait for approval. After approval: `pnpm --filter <pkg> add <name>` or
`uv add --directory worker <name>`, run `pnpm check`, and note it in docs/PROGRESS.md.
