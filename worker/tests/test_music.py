# numpy comes with the `ml` group, which CI does not install.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
import wave
from pathlib import Path

import pytest

pytest.importorskip("numpy")
import numpy as np

from snipster_worker.music import BARS, SR, STEPS, STYLES, loops, render


def test_each_loop_lasts_its_sixteen_bars_and_peaks_below_full_scale() -> None:
    rng = np.random.default_rng(0)
    for make in STYLES.values():
        style, parts = make(rng)
        loop = render(style, parts)
        assert len(loop) == int(BARS * STEPS * 60 / style.bpm / 4 * SR)
        assert 0.79 < np.max(np.abs(loop)) <= 0.8


def test_loops_writes_a_mono_48k_wav_per_style(tmp_path: Path) -> None:
    loops(str(tmp_path))
    for name in STYLES:
        with wave.open(str(tmp_path / f"{name}.wav")) as track:
            assert (track.getnchannels(), track.getframerate()) == (1, SR)
            assert track.getnframes() > 10 * SR
