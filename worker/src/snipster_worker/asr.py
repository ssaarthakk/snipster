# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""WhisperX transcription + word alignment → asr.json (raw words; sentences are built in core).

Long streams are transcribed in 30-minute chunks read straight from the WAV file: loading a 4 h
stream whole (plus WhisperX's intermediate results) ran a 16 GB machine out of memory. Models are
loaded once and reused for every chunk.
"""

import gc
import json
import math
import wave
from pathlib import Path
from typing import TypedDict

from snipster_worker.protocol import emit

MODEL = "large-v3-turbo"
CHUNK_S = 30 * 60
SAMPLE_RATE = 16_000


def chunk_starts(total_s: float) -> list[float]:
    """Start times of the chunks that cover the whole file."""
    return [i * CHUNK_S for i in range(max(1, math.ceil(total_s / CHUNK_S)))]


class AsrWord(TypedDict):
    text: str
    start: float | None
    end: float | None
    score: float | None


def offset_words(words: list[AsrWord], start_s: float) -> list[AsrWord]:
    """Chunk-relative word times → file times (unaligned words keep None)."""

    def shift(t: float | None) -> float | None:
        return None if t is None else round(t + start_s, 3)

    return [
        {"text": w["text"], "start": shift(w["start"]), "end": shift(w["end"]), "score": w["score"]}
        for w in words
    ]


def _duration(path: str) -> float:
    # _read_chunk reads raw frames as 16-bit mono: any other WAV would decode as noise.
    with wave.open(path, "rb") as wav:
        shape = (wav.getframerate(), wav.getnchannels(), wav.getsampwidth())
        if shape != (SAMPLE_RATE, 1, 2):
            raise ValueError(f"expected {SAMPLE_RATE} Hz mono 16-bit audio, got {shape}")
        return wav.getnframes() / SAMPLE_RATE


def _read_chunk(path: str, start_s: float):
    import numpy as np

    with wave.open(path, "rb") as wav:
        wav.setpos(min(int(start_s * SAMPLE_RATE), wav.getnframes()))
        frames = wav.readframes(int(CHUNK_S * SAMPLE_RATE))
    return np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0


class _Transcriber:
    """Holds the loaded models across chunks; falls back to smaller settings on GPU OOM."""

    def __init__(self, device: str) -> None:
        self.device = device
        self.settings = [("float16", 8), ("int8_float16", 2)] if device == "cuda" else [("int8", 4)]
        self.level = 0
        self.model = self._load()
        self.language: str | None = None
        self.align = None

    def _load(self):
        import whisperx

        compute_type = self.settings[self.level][0]
        emit("progress", stage="transcribe", compute_type=compute_type)
        return whisperx.load_model(MODEL, self.device, compute_type=compute_type)

    def _segments(self, audio) -> dict:
        import torch

        while True:
            try:
                batch = self.settings[self.level][1]
                return self.model.transcribe(audio, batch_size=batch, language=self.language)
            except torch.cuda.OutOfMemoryError as error:
                if self.level + 1 >= len(self.settings):
                    message = "transcription ran out of GPU memory with every setting"
                    raise RuntimeError(message) from error
                emit("log", msg="GPU out of memory, retrying with a smaller model setting")
                del self.model
                gc.collect()
                torch.cuda.empty_cache()
                self.level += 1
                self.model = self._load()

    def words(self, audio) -> list[AsrWord]:
        import whisperx

        result = self._segments(audio)
        self.language = self.language or result["language"]
        if self.align is None:
            self.align = whisperx.load_align_model(language_code=self.language, device=self.device)
        model, metadata = self.align
        aligned = whisperx.align(result["segments"], model, metadata, audio, self.device)
        return [
            {
                "text": word.get("word", ""),
                "start": word.get("start"),
                "end": word.get("end"),
                "score": word.get("score"),
            }
            for segment in aligned["segments"]
            for word in segment.get("words", [])
        ]


def transcribe(audio_path: str, out_path: str) -> None:
    import torch

    transcriber = _Transcriber("cuda" if torch.cuda.is_available() else "cpu")
    starts = chunk_starts(_duration(audio_path))
    words: list[AsrWord] = []
    for i, start in enumerate(starts):
        emit("progress", stage="transcribe", pct=round(100 * i / len(starts)))
        words.extend(offset_words(transcriber.words(_read_chunk(audio_path, start)), start))
        gc.collect()
    result = {"language": transcriber.language or "en", "words": words}
    Path(out_path).write_text(json.dumps(result), "utf-8")
