import json
import sys

import pytest

from snipster_worker.cli import main


@pytest.fixture(autouse=True)
def restore_stdout():  # main() redirects sys.stdout to stderr for the rest of the process
    original = sys.stdout
    yield
    sys.stdout = original


def lines(capfd: pytest.CaptureFixture[str]) -> list[dict[str, object]]:
    return [json.loads(line) for line in capfd.readouterr().out.splitlines()]


def test_noop_prints_one_result_line(capfd: pytest.CaptureFixture[str]) -> None:
    assert main(["noop"]) == 0
    assert lines(capfd) == [{"type": "result", "command": "noop"}]


def test_library_prints_go_to_stderr_not_the_protocol(capfd: pytest.CaptureFixture[str]) -> None:
    main(["noop"])
    print("Downloading model...")
    captured = capfd.readouterr()
    assert "Downloading" not in captured.out
    assert "Downloading" in captured.err


def test_a_failing_command_ends_with_an_error_line(capfd: pytest.CaptureFixture[str]) -> None:
    assert main(["transcribe"]) == 1  # no paths given
    assert lines(capfd)[-1]["type"] == "error"
