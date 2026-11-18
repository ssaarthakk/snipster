"""Command-line entry point. Every command emits JSON lines only (see protocol.py)."""

import argparse
import importlib
import sys
import traceback
from collections.abc import Callable

from snipster_worker.protocol import WorkerError, claim_stdout, emit

# Each analysis command's module and function, imported only when it runs (CI does not install
# the `ml` group).
ANALYSIS = {
    "transcribe": ("asr", "transcribe"),
    "diarize": ("diarize", "diarize"),
    "faces": ("faces", "faces"),
    "camfind": ("camfind", "camfind"),
    "audio-events": ("audio_events", "audio_events"),
    "speak": ("breeze", "speak"),
    "voice-design": ("breeze", "design_voices"),
    "music": ("music", "loops"),
}
COMMANDS = ["noop", "doctor", *ANALYSIS]


def _analysis(command: str) -> Callable[..., None]:
    module, name = ANALYSIS[command]
    return getattr(importlib.import_module(f"snipster_worker.{module}"), name)


def _run(command: str, paths: list[str]) -> dict[str, object]:
    if command == "noop":
        return {}
    if command == "doctor":
        from snipster_worker.doctor import doctor

        return doctor()
    _analysis(command)(*paths)
    return {"file": paths[-1]}


def main(argv: list[str] | None = None) -> int:
    claim_stdout()
    parser = argparse.ArgumentParser(prog="snipster-worker")
    parser.add_argument("command", choices=COMMANDS)
    parser.add_argument("paths", nargs="*", help="input file(s), then the output file")
    args = parser.parse_args(argv)
    try:
        emit("result", command=args.command, **_run(args.command, args.paths))
    except WorkerError as error:
        emit("error", msg=str(error))
        return 1
    except Exception as error:  # any other failure still ends with a protocol line
        traceback.print_exc()
        emit("error", msg=f"{type(error).__name__}: {error}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
