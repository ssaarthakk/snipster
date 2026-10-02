"""Command-line entry point. Every command emits JSON lines only (see protocol.py)."""

import argparse
import sys
import traceback
from collections.abc import Callable

from snipster_worker.protocol import WorkerError, claim_stdout, emit

COMMANDS = ["noop", "doctor", "transcribe", "diarize", "faces", "camfind", "audio-events"]


def _analysis(command: str) -> Callable[..., None]:
    """Imports a command's ML stack only when it runs (CI does not install the `ml` group)."""
    if command == "transcribe":
        from snipster_worker.asr import transcribe

        return transcribe
    if command == "diarize":
        from snipster_worker.diarize import diarize

        return diarize
    if command == "faces":
        from snipster_worker.faces import faces

        return faces
    if command == "camfind":
        from snipster_worker.camfind import camfind

        return camfind
    from snipster_worker.audio_events import audio_events

    return audio_events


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
