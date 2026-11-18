import json
import os
from pathlib import Path
from urllib.request import urlopen

import pytest

from snipster_worker.breeze import heard_well, speak

SERVER = "http://127.0.0.1:8388"


def test_heard_well_passes_a_line_heard_with_other_punctuation() -> None:
    assert heard_well("He had no idea, bro.", "he had no idea bro")


def test_heard_well_fails_a_line_with_skipped_words() -> None:
    assert not heard_well("Then the cops showed up out of nowhere.", "then the cops")


def _comfy_up() -> bool:
    try:
        with urlopen(f"{SERVER}/system_stats", timeout=3) as response:
            return response.status == 200
    except OSError:
        return False


def _reference() -> Path:
    """The picked narrator voice, or a skip when none was designed on this PC."""
    data = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "Snipster" / "voice"
    voice = data / "reference.flac"
    if not voice.exists():
        pytest.skip("no narrator voice picked in Settings")
    return voice


@pytest.mark.heavy
def test_speak_speaks_and_times_one_line(tmp_path: Path) -> None:
    if not _comfy_up():
        pytest.skip(f"ComfyUI is not running at {SERVER}")
    reference = _reference()
    text = "Nobody saw this coming."
    request = {
        "server": SERVER,
        "reference": str(reference),
        "referenceText": (reference.with_suffix(".txt")).read_text("utf-8"),
        "lines": [{"text": text, "file": str(tmp_path / "line.flac")}],
    }
    (tmp_path / "request.json").write_text(json.dumps(request), "utf-8")
    speak(str(tmp_path / "request.json"), str(tmp_path / "out.json"))
    [line] = json.loads((tmp_path / "out.json").read_text("utf-8"))["lines"]
    assert 0.5 < line["durationS"] < 5
    assert line["words"][0]["text"] == "Nobody"
    assert (tmp_path / "line.flac").stat().st_size > 0
