# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""Breeze TTS 2 through ComfyUI (ported from lasttake's breeze_speak.py, same owner).

`speak`: each narration line in the channel's voice (VoiceClone of the picked reference), heard
back by WhisperX and spoken again with the next seed when it was garbled, then timed word by word.
`voice-design`: candidate narrator voices from an instruction (VoiceDesign), one per seed.

Breeze's weights and the audio they make are licensed for research and non-commercial use only.
ponytail: non-commercial until a licence is bought from RESONIA, Inc. or the engine is swapped
(docs/decisions/0013-breeze-narration.md).
"""

import json
import os
import re
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path

from snipster_worker import comfy
from snipster_worker.comfy import node
from snipster_worker.protocol import WorkerError, emit

MODEL = "int8 hybrid (recommended)"
# On the 6 GB card the model pages between RAM and VRAM: ~46 s of work per second of speech.
TIMEOUT_S = 30 * 60
# Breeze reads a line differently with each seed, so a second try mostly fixes a garbled word.
TRIES = 3
# How much of the line WhisperX must hear back, as a share of matching words.
HEARD_RATIO = 0.8
SAMPLE_RATE = 16_000
# What torch raises when ComfyUI, short of VRAM, loaded only part of the voice codec to the card.
# A cached model stays split, so every line after fails until it is reloaded.
SPLIT_CODEC = re.compile(
    r"must have the same device|weight type \(torch\.cuda\.\w+\) should be the same"
)

# The node pack's defaults (lasttake's tuned values).
SAMPLING: dict[str, object] = {
    "max_new_tokens": 1500,
    "temperature": 0.9,
    "top_k": 50,
    "top_p": 1.0,
    "repetition_penalty": 1.1,
    "depth_temperature": 0.9,
    "depth_top_k": 50,
    "depth_top_p": 1.0,
}


def _model() -> dict[str, object]:
    # Eager decode: CUDA graphs need every weight in VRAM, more than the 6 GB card has free.
    return node(
        "BreezeTTS2LoadModel",
        model=MODEL,
        dtype="auto",
        device="auto",
        attention="auto",
        decode_mode="eager",
        download_if_missing=False,
    )


def clone_workflow(text: str, seed: int, reference: str, reference_text: str) -> dict[str, object]:
    # cfg 1 clones the reference as it is.
    return {
        "model": _model(),
        "reference": node("LoadAudio", audio=reference),
        "speak": node(
            "BreezeTTS2VoiceClone",
            breeze_model=["model", 0],
            text=text,
            reference_audio=["reference", 0],
            reference_text=reference_text,
            cfg_scale=1.0,
            seed=seed,
            **SAMPLING,
        ),
        "save": node("SaveAudio", audio=["speak", 0], filename_prefix="snipster/line"),
    }


def design_workflow(text: str, instruction: str, seed: int) -> dict[str, object]:
    # cfg 4: the node's recommended guidance for following an instruction.
    return {
        "model": _model(),
        "speak": node(
            "BreezeTTS2VoiceDesign",
            breeze_model=["model", 0],
            text=text,
            instruction=instruction,
            cfg_scale=4.0,
            seed=seed,
            **SAMPLING,
        ),
        "save": node("SaveAudio", audio=["speak", 0], filename_prefix="snipster/voice"),
    }


def _run(server: str, work: dict[str, object], what: str) -> list[dict[str, str]]:
    """Runs `work`, reloading the model once if ComfyUI split it between CPU and GPU."""
    try:
        return comfy.run(server, work, TIMEOUT_S, what)["audio"]
    except comfy.PromptFailedError as failure:
        if not SPLIT_CODEC.search(failure.exception_message):
            raise
    emit("log", msg="Reloading Breeze TTS: ComfyUI split it between the CPU and the graphics card")
    comfy.free(server)
    return comfy.run(server, work, TIMEOUT_S, what)["audio"]


def _save(server: str, clips: list[dict[str, str]], out: Path) -> None:
    # Renamed into place, so a killed run never leaves a line that looks finished.
    [clip] = clips
    partial = out.with_suffix(".partial.flac")
    partial.parent.mkdir(parents=True, exist_ok=True)
    partial.write_bytes(comfy.fetch(server, clip))
    os.replace(partial, out)


def _normalized(text: str) -> list[str]:
    return re.sub(r"[^a-z0-9' ]", " ", text.lower()).split()


def heard_well(text: str, heard: str) -> bool:
    """Whether WhisperX heard most of the line's words, in order."""
    ratio = SequenceMatcher(None, _normalized(text), _normalized(heard)).ratio()
    return ratio >= HEARD_RATIO


@dataclass
class Line:
    text: str
    file: Path
    tries: int = 0


def _read_16k(path: Path):
    import whisperx

    return whisperx.load_audio(str(path), SAMPLE_RATE)


def _speak_round(server: str, voice: tuple[str, str], lines: list[Line]) -> None:
    reference, reference_text = voice
    for i, line in enumerate(lines):
        line.tries += 1
        emit("progress", stage="speak", pct=round(100 * i / len(lines)))
        emit("log", msg=f"speaking line {i + 1} of {len(lines)} (try {line.tries})")
        work = clone_workflow(line.text, line.tries, reference, reference_text)
        _save(server, _run(server, work, f"speak '{line.text}'"), line.file)


def _garbled(transcriber, lines: list[Line]) -> list[Line]:
    """The lines WhisperX did not hear in full and that have tries left."""
    again: list[Line] = []
    for line in lines:
        heard = " ".join(w["text"] for w in transcriber.words(_read_16k(line.file)))
        if heard_well(line.text, heard):
            continue
        if line.tries < TRIES:
            emit("log", msg=f"heard '{heard}' for '{line.text}': speaking it again")
            again.append(line)
        else:
            emit("log", msg=f"heard '{heard}' for '{line.text}' after {TRIES} tries: kept")
    return again


def _timed(transcriber, line: Line) -> dict[str, object]:
    audio = _read_16k(line.file)
    duration = len(audio) / SAMPLE_RATE
    segments = [{"text": line.text, "start": 0.0, "end": duration}]
    words = [
        {"text": w["text"], "start": w["start"], "end": w["end"]}
        for w in transcriber.aligned(segments, audio)
        if w["start"] is not None and w["end"] is not None
    ]
    return {"durationS": round(duration, 3), "words": words}


def speak(request_path: str, out_path: str) -> None:
    """request: {server, reference, referenceText, lines: [{text, file}]} → {lines: [...]}."""
    import torch

    from snipster_worker.asr import Transcriber

    request = json.loads(Path(request_path).read_text("utf-8"))
    server = request["server"]
    voice = (comfy.upload(server, Path(request["reference"])), request["referenceText"])
    lines = [Line(entry["text"], Path(entry["file"])) for entry in request["lines"]]
    transcriber = None
    pending = lines
    while pending:
        _speak_round(server, voice, pending)
        # Breeze leaves the card before WhisperX loads; the next round loads it again.
        comfy.free(server)
        transcriber = transcriber or Transcriber("cuda" if torch.cuda.is_available() else "cpu")
        pending = _garbled(transcriber, pending)
    if transcriber is None:
        raise WorkerError("speak: no lines to speak")
    result = {"lines": [_timed(transcriber, line) for line in lines]}
    Path(out_path).write_text(json.dumps(result), "utf-8")


def design_voices(request_path: str) -> None:
    """request: {server, instruction, text, files: [...]} → one candidate voice per file."""
    request = json.loads(Path(request_path).read_text("utf-8"))
    server = request["server"]
    files = [Path(f) for f in request["files"]]
    for seed, file in enumerate(files, start=1):
        emit("progress", stage="voice-design", pct=round(100 * (seed - 1) / len(files)))
        work = design_workflow(request["text"], request["instruction"], seed)
        _save(server, _run(server, work, f"design voice {seed}"), file)
    comfy.free(server)
