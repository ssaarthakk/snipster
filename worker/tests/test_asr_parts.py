import os
from pathlib import Path

from snipster_worker.asr import AsrWord, load_part, part_file, save_part

WORDS: list[AsrWord] = [{"text": "hi", "start": 1801.25, "end": 1801.5, "score": 0.9}]


def _audio(tmp_path: Path) -> str:
    audio = tmp_path / "audio.wav"
    audio.write_bytes(b"\0" * 16)
    return str(audio)


def test_a_saved_chunk_is_found_again_on_the_next_run(tmp_path: Path):
    part = part_file(_audio(tmp_path), str(tmp_path / "asr.json"), 1800)
    assert load_part(part) is None
    save_part(part, "ja", WORDS)
    assert load_part(part) == {"language": "ja", "words": WORDS}


def test_a_new_audio_file_does_not_reuse_old_chunks(tmp_path: Path):
    audio = _audio(tmp_path)
    out = str(tmp_path / "asr.json")
    before = part_file(audio, out, 0)
    os.utime(audio, ns=(0, 1_000_000_000))
    assert part_file(audio, out, 0) != before
