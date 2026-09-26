# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""WhisperX transcription + word alignment → asr.json (raw words; sentences are built in core)."""

import gc
import json
from pathlib import Path

from snipster_worker.protocol import emit

MODEL = "large-v3-turbo"


def _transcribe_segments(audio, device: str):
    import torch
    import whisperx

    # Try fast settings first; on a GPU out-of-memory error retry once with a smaller footprint.
    attempts = [("float16", 8), ("int8_float16", 2)] if device == "cuda" else [("int8", 4)]
    for compute_type, batch_size in attempts:
        try:
            model = whisperx.load_model(MODEL, device, compute_type=compute_type)
            emit("progress", stage="transcribe", compute_type=compute_type)
            result = model.transcribe(audio, batch_size=batch_size)
            del model
            return result
        except torch.cuda.OutOfMemoryError:
            emit("log", msg=f"GPU out of memory with {compute_type}, retrying smaller")
            gc.collect()
            torch.cuda.empty_cache()
    raise RuntimeError("transcription ran out of GPU memory with every setting")


def transcribe(audio_path: str, out_path: str) -> None:
    import torch
    import whisperx

    device = "cuda" if torch.cuda.is_available() else "cpu"
    audio = whisperx.load_audio(audio_path)
    result = _transcribe_segments(audio, device)
    language = result["language"]
    gc.collect()
    torch.cuda.empty_cache()

    emit("progress", stage="align", language=language)
    align_model, metadata = whisperx.load_align_model(language_code=language, device=device)
    aligned = whisperx.align(result["segments"], align_model, metadata, audio, device)
    words = [
        {
            "text": word.get("word", ""),
            "start": word.get("start"),
            "end": word.get("end"),
            "score": word.get("score"),
        }
        for segment in aligned["segments"]
        for word in segment.get("words", [])
    ]
    Path(out_path).write_text(json.dumps({"language": language, "words": words}), "utf-8")
