import pytest

from snipster_worker.diarize import Turn, chunks, file_turns


def test_a_short_file_is_one_chunk():
    assert chunks(3600.0) == [(0.0, 3600.0)]


def test_a_long_stream_splits_into_equal_chunks_of_at_most_2_hours():
    parts = chunks(59_753.6)
    assert len(parts) == 9
    assert all(length <= 2 * 3600 for _, length in parts)
    assert parts[-1][0] + parts[-1][1] == pytest.approx(59_753.6)


def test_one_chunk_keeps_pyannote_labels():
    turns: list[Turn] = [{"start": 1.0, "end": 2.0, "speaker": "SPEAKER_00"}]
    assert file_turns(turns, 0.0, 0, 1) == turns


def test_several_chunks_shift_times_and_name_the_chunk_in_each_label():
    turns: list[Turn] = [{"start": 1.0, "end": 2.5, "speaker": "SPEAKER_00"}]
    assert file_turns(turns, 7200.0, 1, 3) == [
        {"start": 7201.0, "end": 7202.5, "speaker": "SPEAKER_00_P2"}
    ]
