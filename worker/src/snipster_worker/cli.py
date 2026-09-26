"""Command-line entry point. Every command emits JSON lines only."""

import argparse
import json
import sys
from typing import Any


def emit(line_type: str, **fields: Any) -> None:
    print(json.dumps({"type": line_type, **fields}), flush=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="snipster-worker")
    parser.add_argument("command", choices=["noop"])
    args = parser.parse_args(argv)
    if args.command == "noop":
        emit("result", command="noop")
    return 0


if __name__ == "__main__":
    sys.exit(main())
