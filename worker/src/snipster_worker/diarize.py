# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""pyannote community-1 speaker diarization → diarization.json (speaker turns)."""

import json
from pathlib import Path
from typing import Any

from snipster_worker.protocol import WorkerError, emit

PIPELINE = "pyannote/speaker-diarization-community-1"
SAMPLE_RATE = 16_000


def diarize(audio_path: str, out_path: str) -> None:
    # pyannote's own Hub client: HF_TOKEN, else the login `hf auth login` saved. The daemon the app
    # starts doesn't inherit a token set only in some terminal.
    from huggingface_hub import get_token

    token = get_token()
    if not token:
        raise WorkerError("no Hugging Face token: set HF_TOKEN or run `hf auth login`")

    import torch
    import whisperx
    from pyannote.audio import Pipeline

    pipeline = Pipeline.from_pretrained(PIPELINE, token=token)
    if pipeline is None:
        raise WorkerError(f"could not load {PIPELINE}: accept its terms on huggingface.co first")
    if torch.cuda.is_available():
        pipeline.to(torch.device("cuda"))
    emit("progress", stage="diarize")
    # An in-memory waveform avoids pyannote's torchcodec file decoding, which needs shared
    # FFmpeg DLLs on Windows (ADR-0006).
    waveform = torch.from_numpy(whisperx.load_audio(audio_path))[None, :]
    # pyannote 4 returns a DiarizeOutput, but its stubs still describe the 3.x iterator.
    output: Any = pipeline({"waveform": waveform, "sample_rate": SAMPLE_RATE})
    # The exclusive view has no overlapping speech, so every word maps to one speaker.
    annotation = output.exclusive_speaker_diarization or output.speaker_diarization
    turns = [
        {"start": round(segment.start, 3), "end": round(segment.end, 3), "speaker": speaker}
        for segment, _, speaker in annotation.itertracks(yield_label=True)
    ]
    Path(out_path).write_text(json.dumps({"turns": turns}), "utf-8")
