# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""pyannote community-1 speaker diarization → diarization.json (speaker turns).

Long streams are diarized in chunks of at most 2 h read straight from the WAV file: a 16.6 h stream
diarized whole took 10 GB, paged on a 16 GB machine and hit the 3 h timeout every time.
"""

import gc
import json
import math
from pathlib import Path
from typing import Any, TypedDict

from snipster_worker.asr import read_chunk, wav_duration
from snipster_worker.protocol import WorkerError, emit

PIPELINE = "pyannote/speaker-diarization-community-1"
SAMPLE_RATE = 16_000
MAX_CHUNK_S = 2 * 3600


class Turn(TypedDict):
    start: float
    end: float
    speaker: str


def chunks(total_s: float) -> list[tuple[float, float]]:
    """(start, length) of equal chunks that cover the file: no tiny last chunk."""
    count = max(1, math.ceil(total_s / MAX_CHUNK_S))
    length = total_s / count
    return [(i * length, length) for i in range(count)]


def file_turns(turns: list[Turn], start_s: float, part: int, parts: int) -> list[Turn]:
    """Chunk times → file times. pyannote numbers speakers anew in every chunk, so with several
    chunks each label names its chunk: SPEAKER_00 of one chunk isn't the same person in the next."""
    return [
        {
            "start": round(t["start"] + start_s, 3),
            "end": round(t["end"] + start_s, 3),
            "speaker": t["speaker"] if parts == 1 else f"{t['speaker']}_P{part + 1}",
        }
        for t in turns
    ]


def _load_pipeline() -> Any:
    # pyannote's own Hub client: HF_TOKEN, else the login `hf auth login` saved. The daemon the app
    # starts doesn't inherit a token set only in some terminal.
    from huggingface_hub import get_token

    token = get_token()
    if not token:
        raise WorkerError("no Hugging Face token: set HF_TOKEN or run `hf auth login`")

    import torch
    from pyannote.audio import Pipeline

    pipeline = Pipeline.from_pretrained(PIPELINE, token=token)
    if pipeline is None:
        raise WorkerError(f"could not load {PIPELINE}: accept its terms on huggingface.co first")
    if torch.cuda.is_available():
        pipeline.to(torch.device("cuda"))
    return pipeline


def _diarize_chunk(pipeline: Any, audio_path: str, start_s: float, length_s: float) -> list[Turn]:
    import torch

    # An in-memory waveform avoids pyannote's torchcodec file decoding, which needs shared
    # FFmpeg DLLs on Windows (ADR-0006).
    waveform = torch.from_numpy(read_chunk(audio_path, start_s, length_s))[None, :]
    # pyannote 4 returns a DiarizeOutput, but its stubs still describe the 3.x iterator.
    output: Any = pipeline({"waveform": waveform, "sample_rate": SAMPLE_RATE})
    # The exclusive view has no overlapping speech, so every word maps to one speaker.
    annotation = output.exclusive_speaker_diarization or output.speaker_diarization
    return [
        {"start": segment.start, "end": segment.end, "speaker": speaker}
        for segment, _, speaker in annotation.itertracks(yield_label=True)
    ]


def diarize(audio_path: str, out_path: str) -> None:
    import torch

    pipeline = _load_pipeline()
    parts = chunks(wav_duration(audio_path))
    turns: list[Turn] = []
    for i, (start, length) in enumerate(parts):
        emit("progress", stage="diarize", pct=round(100 * i / len(parts)))
        chunk = _diarize_chunk(pipeline, audio_path, start, length)
        turns.extend(file_turns(chunk, start, i, len(parts)))
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    Path(out_path).write_text(json.dumps({"turns": turns}), "utf-8")
