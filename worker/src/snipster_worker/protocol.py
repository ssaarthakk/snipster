"""JSON-lines protocol on stdout: progress | log | result | error (validated in core)."""

import json
import sys


def claim_stdout() -> None:
    """Keep stdout for protocol lines only: anything a library prints goes to stderr instead."""
    sys.stdout = sys.stderr


def emit(line_type: str, **fields: object) -> None:
    # The process's real stdout, even after claim_stdout() redirected sys.stdout.
    out = sys.__stdout__ or sys.stdout
    out.write(json.dumps({"type": line_type, **fields}) + "\n")
    out.flush()


class WorkerError(Exception):
    """An expected failure with a message for the user (missing token, bad input)."""
