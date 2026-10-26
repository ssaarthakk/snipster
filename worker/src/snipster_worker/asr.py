# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""WhisperX transcription + word alignment → asr.json (raw words; sentences are built in core).

Long streams are transcribed in 30-minute chunks read straight from the WAV file: loading a 4 h
stream whole (plus WhisperX's intermediate results) ran a 16 GB machine out of memory. Models are
loaded once and reused for every chunk. Each finished chunk is saved in asr-parts/ until asr.json
is written: a 6 h stream takes hours, and a restarted daemon used to start it again from 0%.
"""

import gc
import json
import math
import shutil
import wave
from collections import Counter
from pathlib import Path
from typing import TypedDict

from snipster_worker.protocol import emit

MODEL = "large-v3-turbo"
CHUNK_S = 30 * 60
SAMPLE_RATE = 16_000
PARTS_DIR = "asr-parts"
PROBE_S = 30
PROBES = 10


def chunk_starts(total_s: float) -> list[float]:
    """Start times of the chunks that cover the whole file."""
    return [i * CHUNK_S for i in range(max(1, math.ceil(total_s / CHUNK_S)))]


def probe_starts(samples: int) -> list[int]:
    """Where the language-detection windows start: spread evenly over the whole stream."""
    window = PROBE_S * SAMPLE_RATE
    if samples <= window:
        return [0]
    return [round(i * (samples - window) / (PROBES - 1)) for i in range(PROBES)]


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


class AsrPart(TypedDict):
    language: str | None
    words: list[AsrWord]


def part_file(audio_path: str, out_path: str, start_s: float) -> Path:
    """Where one chunk's words wait. Named after the WAV's size and mtime, so a new audio.wav never
    picks up another file's words."""
    stat = Path(audio_path).stat()
    name = f"{stat.st_size}-{stat.st_mtime_ns}-{int(start_s)}.json"
    return Path(out_path).parent / PARTS_DIR / name


def load_part(part: Path) -> AsrPart | None:
    return json.loads(part.read_text("utf-8")) if part.exists() else None


def save_part(part: Path, language: str | None, words: list[AsrWord]) -> None:
    # Written whole, then renamed: a run killed mid-write leaves no half part to load next time.
    part.parent.mkdir(exist_ok=True)
    temp = part.with_suffix(".tmp")
    temp.write_text(json.dumps({"language": language, "words": words}), "utf-8")
    temp.replace(part)


def wav_duration(path: str) -> float:
    # read_chunk reads raw frames as 16-bit mono: any other WAV would decode as noise.
    with wave.open(path, "rb") as wav:
        shape = (wav.getframerate(), wav.getnchannels(), wav.getsampwidth())
        if shape != (SAMPLE_RATE, 1, 2):
            raise ValueError(f"expected {SAMPLE_RATE} Hz mono 16-bit audio, got {shape}")
        return wav.getnframes() / SAMPLE_RATE


def read_chunk(path: str, start_s: float, length_s: float = CHUNK_S):
    import numpy as np

    with wave.open(path, "rb") as wav:
        wav.setpos(min(int(start_s * SAMPLE_RATE), wav.getnframes()))
        frames = wav.readframes(int(length_s * SAMPLE_RATE))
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

    def detect_language(self, audio_path: str) -> str:
        # WhisperX listens to the first 30 s only: a stream's intro music came out as "ja" and every
        # word after it was aligned as Japanese. Windows over the first chunk weren't enough either:
        # a 3D live's first 30 min of J-pop songs voted "ja" for an English stream (2026-10-20).
        starts = probe_starts(int(wav_duration(audio_path) * SAMPLE_RATE))
        votes = Counter(
            self.model.detect_language(read_chunk(audio_path, s / SAMPLE_RATE, PROBE_S))
            for s in starts
        )
        language = votes.most_common(1)[0][0]
        emit("log", msg=f"language {language} ({votes[language]} of {len(starts)} windows)")
        return language

    def words(self, audio) -> list[AsrWord]:
        import whisperx

        result = self._segments(audio)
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
    starts = chunk_starts(wav_duration(audio_path))
    words: list[AsrWord] = []
    for i, start in enumerate(starts):
        emit("progress", stage="transcribe", pct=round(100 * i / len(starts)))
        part = part_file(audio_path, out_path, start)
        saved = load_part(part)
        if saved is None:
            transcriber.language = transcriber.language or transcriber.detect_language(audio_path)
            chunk = offset_words(transcriber.words(read_chunk(audio_path, start)), start)
            save_part(part, transcriber.language, chunk)
            gc.collect()
        else:
            emit("log", msg=f"chunk {i + 1} of {len(starts)} kept from an earlier run")
            transcriber.language = transcriber.language or saved["language"]
            chunk = saved["words"]
        words.extend(chunk)
    result = {"language": transcriber.language or "en", "words": words}
    Path(out_path).write_text(json.dumps(result), "utf-8")
    shutil.rmtree(Path(out_path).parent / PARTS_DIR)
