# Security policy

Snipster runs on your own PC and holds sensitive things: your YouTube channels' OAuth tokens, your Twitch app credentials, and a local API for the desktop app. Please report security problems privately.

## Reporting a vulnerability
- Use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) on this repository, or contact the maintainer through GitHub ([@ssaarthakk](https://github.com/ssaarthakk)).
- **Please do not open a public issue** for security problems.
- Include what you found, how to reproduce it, and its impact. You'll get an answer within a week.

## Scope
- The local daemon API: 127.0.0.1 only, guarded by a random token in the app-data folder.
- The Electron app: context isolation, a sandboxed renderer, and a strict content security policy.
- Storage of OAuth tokens and credentials in the local database.
- The handling of files downloaded from video platforms.

## Supported versions
Only the latest release gets security fixes while Snipster is pre-1.0.
