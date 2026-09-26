import json

import pytest

from snipster_worker.cli import main


def test_noop_prints_one_result_line(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["noop"]) == 0

    lines = capsys.readouterr().out.splitlines()

    assert len(lines) == 1
    assert json.loads(lines[0]) == {"type": "result", "command": "noop"}
