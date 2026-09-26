# 0001. The daemon owns the database and job queue

Date: 2026-09-26 · Status: accepted

## Context
Both the Electron app and the background service need job state. Two processes writing one SQLite file
invites locking bugs, and using `better-sqlite3` inside Electron means rebuilding native modules for it.

## Decision
`packages/daemon` is the only process that opens the database and runs the job queue.
`packages/app` is a client: it talks to the daemon over IPC/HTTP and never imports `core`.

## Consequences
- One writer, no cross-process locking; native modules are built only for plain Node.
- The app needs a small client API to the daemon; the daemon must be running for the UI to show data.
