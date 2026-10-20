from snipster_worker.asr import AsrWord, chunk_starts, offset_words, probe_starts


def test_one_chunk_for_a_short_file():
    assert chunk_starts(600.0) == [0]


def test_chunks_cover_a_long_stream_in_30_minute_steps():
    assert chunk_starts(4.4 * 3600) == [0, 1800, 3600, 5400, 7200, 9000, 10800, 12600, 14400]


def test_word_times_move_to_file_time_and_unaligned_words_stay_unaligned():
    words: list[AsrWord] = [
        {"text": "hi", "start": 1.25, "end": 1.5, "score": 0.9},
        {"text": "42", "start": None, "end": None, "score": None},
    ]
    assert offset_words(words, 1800) == [
        {"text": "hi", "start": 1801.25, "end": 1801.5, "score": 0.9},
        {"text": "42", "start": None, "end": None, "score": None},
    ]


def test_language_is_detected_once_on_a_short_file():
    assert probe_starts(20 * 16_000) == [0]


def test_language_windows_spread_over_the_whole_stream_not_just_its_first_chunk():
    # A 62 min 3D live opened with 30 min of songs: half the windows must land after them.
    starts = probe_starts(3740 * 16_000)
    assert len(starts) == 10
    assert starts[0] == 0
    assert starts[-1] == (3740 - 30) * 16_000
    assert sum(s >= 1800 * 16_000 for s in starts) == 5
