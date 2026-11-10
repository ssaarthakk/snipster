# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""AudioSet classifier (AST) on sliding windows → audio_scores.json; ranges are built in core."""

import json
from pathlib import Path

from snipster_worker.protocol import emit

MODEL = "MIT/ast-finetuned-audioset-10-10-0.4593"
SAMPLE_RATE = 16_000
WINDOW_S = 2.0
HOP_S = 1.0
BATCH = 16
# Snipster label -> AudioSet classes whose best score it takes.
GROUPS = {
    "laughter": ["Laughter", "Giggle", "Snicker", "Belly laugh", "Chuckle, chortle"],
    "applause": ["Applause", "Clapping"],
    "cheering": ["Cheering"],
    "music": ["Music"],
    "screaming": ["Screaming", "Shout", "Yell", "Children shouting", "Whoop"],
    "gasp": ["Gasp"],
    "explosion": ["Explosion", "Boom", "Burst, pop", "Gunshot, gunfire"],
    "crowd": ["Crowd"],
    "crying": ["Crying, sobbing"],
    "siren": ["Siren", "Police car (siren)", "Emergency vehicle"],
    "crash": ["Smash, crash", "Skidding", "Tire squeal", "Shatter", "Glass"],
}


def audio_events(audio_path: str, out_path: str) -> None:
    import torch
    import whisperx
    from transformers import ASTFeatureExtractor, ASTForAudioClassification

    device = "cuda" if torch.cuda.is_available() else "cpu"
    extractor = ASTFeatureExtractor.from_pretrained(MODEL)
    model = ASTForAudioClassification.from_pretrained(MODEL)
    # transformers types `.to` through a decorator pyright misreads; it accepts a device string.
    model = model.to(device).eval()  # pyright: ignore[reportArgumentType]
    label2id = model.config.label2id or {}
    columns = [[label2id[name] for name in names] for names in GROUPS.values()]

    audio = whisperx.load_audio(audio_path)
    window, hop = int(WINDOW_S * SAMPLE_RATE), int(HOP_S * SAMPLE_RATE)
    starts = list(range(0, max(1, len(audio) - window + 1), hop))
    scores: list[list[float]] = []
    for i in range(0, len(starts), BATCH):
        chunks = [audio[s : s + window] for s in starts[i : i + BATCH]]
        inputs = extractor(chunks, sampling_rate=SAMPLE_RATE, return_tensors="pt").to(device)
        # Half precision on the GPU: 96 s -> 73 s on an 18 min video, scores within 0.002.
        half = torch.autocast(device_type="cuda", dtype=torch.float16, enabled=device == "cuda")
        with torch.no_grad(), half:
            probs = torch.sigmoid(model(**inputs).logits.float()).cpu()
        scores.extend([round(float(row[ids].max()), 3) for ids in columns] for row in probs)
        emit("progress", stage="audio-events", pct=min(100, round(100 * (i + BATCH) / len(starts))))

    result = {"hopS": HOP_S, "windowS": WINDOW_S, "labels": list(GROUPS), "scores": scores}
    Path(out_path).write_text(json.dumps(result), "utf-8")
