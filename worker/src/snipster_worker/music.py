# numpy ships with torch in the `ml` group, which CI does not install, so this file is checked like
# the ML wrappers.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""Music beds for Shorts (16b): three 16-bar loops (phonk, lo-fi, synthwave) synthesized here, so
no Content ID can claim them. Tracks the user drops in the library win over these (core
steps/music.ts). Each loop's tail wraps around to its start, so it loops without a click.
"""

import wave
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from snipster_worker.protocol import emit

SR = 48_000
BARS = 16
STEPS = 16  # sixteenth notes per bar
SEED = 16
PEAK = 0.8

Chord = tuple[int, ...]  # semitones above the style's root
Sound = Callable[[Chord, int], np.ndarray]  # a hit, from its bar's chord and its step


@dataclass(frozen=True)
class Part:
    pattern: str  # one bar of sixteenths: "x" plays
    sound: Sound
    gain: float


@dataclass(frozen=True)
class Style:
    bpm: float
    root: float  # Hz
    chords: tuple[Chord, ...]  # one per bar, repeating


def _t(seconds: float) -> np.ndarray:
    return np.arange(int(seconds * SR)) / SR


def _note(style: Style, semitones: int) -> float:
    return style.root * 2 ** (semitones / 12)


def _tone(freq: float, seconds: float, decay: float, shape: str = "sine") -> np.ndarray:
    t = _t(seconds)
    phase = (freq * t) % 1
    shapes = {
        "sine": np.sin(2 * np.pi * phase),
        "triangle": 4 * np.abs(phase - 0.5) - 1,
        "square": 0.5 * np.sign(np.sin(2 * np.pi * phase)),
    }
    return shapes[shape] * np.exp(-t / decay) * np.minimum(1, t / 0.005)


def _kick(_chord: Chord, _step: int) -> np.ndarray:
    t = _t(0.35)
    freq = 45 + 85 * np.exp(-t / 0.04)
    return np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t / 0.12)


def _noise_hit(rng: np.random.Generator, seconds: float, decay: float) -> np.ndarray:
    # The difference of white noise tilts it bright, like a cheap high-pass.
    return np.diff(rng.uniform(-1, 1, int(seconds * SR) + 1)) * np.exp(-_t(seconds) / decay)


def _drums(rng: np.random.Generator, kick: str, snare: str, hat: str) -> list[Part]:
    def snare_hit(_c: Chord, _s: int) -> np.ndarray:
        return 0.5 * _tone(185, 0.25, 0.05) + 0.5 * _noise_hit(rng, 0.25, 0.07)

    def hat_hit(_c: Chord, _s: int) -> np.ndarray:
        return _noise_hit(rng, 0.06, 0.015)

    return [Part(kick, _kick, 1.0), Part(snare, snare_hit, 0.7), Part(hat, hat_hit, 0.15)]


def _phonk(rng: np.random.Generator) -> tuple[Style, list[Part]]:
    style = Style(130, 55.0, ((0, 3, 7), (8, 12, 15), (10, 14, 17), (0, 3, 7)))

    def bass(chord: Chord, _s: int) -> np.ndarray:  # a long, saturated 808
        return np.tanh(2 * _tone(_note(style, chord[0]), 1.2, 0.6))

    def cowbell(chord: Chord, _s: int) -> np.ndarray:
        high = _note(style, chord[0] + 48)
        return _tone(high, 0.3, 0.12, "square") + _tone(high * 1.48, 0.3, 0.12, "square")

    drums = _drums(rng, "x.....x...x.....", "....x.......x...", "x.x.x.x.x.x.x.x.")
    return style, [
        *drums,
        Part("x.....x...x.....", bass, 0.8),
        Part("x..x..x...x..x..", cowbell, 0.2),
    ]


def _lofi(rng: np.random.Generator) -> tuple[Style, list[Part]]:
    style = Style(80, 87.31, ((0, 4, 7, 11), (9, 12, 16, 19), (2, 5, 9, 12), (7, 11, 14, 17)))
    bar_s = 4 * 60 / style.bpm

    def keys(chord: Chord, _s: int) -> np.ndarray:  # a soft electric piano, with tremolo
        notes = sum(_tone(_note(style, n + 12), bar_s, 1.5) for n in chord)
        return notes * (0.8 + 0.2 * np.sin(2 * np.pi * 4 * _t(bar_s)))

    def bass(chord: Chord, _s: int) -> np.ndarray:
        return _tone(_note(style, chord[0]), 0.8, 0.3)

    drums = _drums(rng, "x.......x.x.....", "....x.......x...", "x.x.x.x.x.x.x.x.")
    return style, [
        *drums,
        Part("x.......x.......", bass, 0.6),
        Part("x...............", keys, 0.25),
    ]


def _synthwave(rng: np.random.Generator) -> tuple[Style, list[Part]]:
    style = Style(105, 82.41, ((0, 3, 7), (8, 12, 15), (3, 7, 10), (10, 14, 17)))

    def arp(chord: Chord, step: int) -> np.ndarray:  # up the chord, an octave and two up
        note = chord[step % len(chord)] + 24 + 12 * (step // 8 % 2)
        return _tone(_note(style, note), 0.2, 0.08, "triangle")

    def bass(chord: Chord, _s: int) -> np.ndarray:
        return _tone(_note(style, chord[0]), 0.25, 0.1, "triangle")

    drums = _drums(rng, "x...x...x...x...", "....x.......x...", "..x...x...x...x.")
    return style, [*drums, Part("x.x.x.x.x.x.x.x.", bass, 0.7), Part("x" * STEPS, arp, 0.2)]


STYLES = {"phonk": _phonk, "lofi": _lofi, "synthwave": _synthwave}


def render(style: Style, parts: list[Part]) -> np.ndarray:
    """The loop, peak-normalized: every part's hits laid on the sixteenth grid."""
    step_s = 60 / style.bpm / 4
    length = int(BARS * STEPS * step_s * SR)
    buf = np.zeros(length + 4 * SR)  # room for the last hits to ring out
    for part in parts:
        for i in range(BARS * STEPS):
            if part.pattern[i % STEPS] == "x":
                hit = part.gain * part.sound(style.chords[i // STEPS % len(style.chords)], i)
                at = int(i * step_s * SR)
                buf[at : at + len(hit)] += hit
    loop = buf[:length].copy()
    loop[: len(buf) - length] += buf[length:]
    return PEAK * loop / np.max(np.abs(loop))


def _write(path: Path, samples: np.ndarray) -> None:
    with wave.open(str(path), "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes((samples * 32767).astype("<i2").tobytes())


def loops(out_dir: str) -> None:
    """Writes <name>.wav for each style into out_dir."""
    rng = np.random.default_rng(SEED)
    for n, (name, make) in enumerate(STYLES.items()):
        _write(Path(out_dir) / f"{name}.wav", render(*make(rng)))
        emit("progress", pct=round(100 * (n + 1) / len(STYLES)))
