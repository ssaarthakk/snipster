# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""Faces on the frame's edge tiles inside a Short's source spans → <nn>.cams.json.

A facecam face is too small for the landmarker on the whole frame (at any resolution); on a
full-resolution tile of the edge where the cam sits, it is found (checked on the eval streams).
Core decides which face is the facecam.
"""

import json
from dataclasses import asdict
from pathlib import Path

from snipster_worker.faces import model_path, read_frames, video_size
from snipster_worker.protocol import emit
from snipster_worker.tracking import Box

FPS = 2
# (x0, y0, x1, y1) as fractions of the frame: left and right 40%, top and bottom 55% (they overlap
# in the middle, so a cam there is still whole in one tile).
TILES = ((0.0, 0.0, 0.4, 0.55), (0.0, 0.45, 0.4, 1.0), (0.6, 0.0, 1.0, 0.55), (0.6, 0.45, 1.0, 1.0))
Tile = tuple[float, float, float, float]


def to_frame(box: Box, tile: Tile) -> Box:
    """A box normalized to a tile, normalized to the whole frame instead."""
    x0, y0, x1, y1 = tile
    return Box(x0 + box.x * (x1 - x0), y0 + box.y * (y1 - y0), box.w * (x1 - x0), box.h * (y1 - y0))


def _faces_in(landmarker, pixels, tile: Tile) -> list[Box]:
    import mediapipe as mp
    import numpy as np

    height, width = pixels.shape[:2]
    x0, y0, x1, y1 = tile
    crop = np.ascontiguousarray(
        pixels[int(y0 * height) : int(y1 * height), int(x0 * width) : int(x1 * width)]
    )
    result = landmarker.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=crop))
    boxes = []
    for landmarks in result.face_landmarks:
        xs, ys = [p.x for p in landmarks], [p.y for p in landmarks]
        found = Box(min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))
        boxes.append(to_frame(found, tile))
    return boxes


def camfind(video: str, spans_path: str, out_path: str) -> None:
    import numpy as np
    from mediapipe.tasks.python import BaseOptions, vision

    spans = json.loads(Path(spans_path).read_text("utf-8"))["spans"]
    width, height = video_size(video)
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path())),
        running_mode=vision.RunningMode.IMAGE,
        num_faces=2,
    )
    samples = []
    with vision.FaceLandmarker.create_from_options(options) as landmarker:
        for n, span in enumerate(spans):
            frames = read_frames(video, width, height, FPS, (span["start"], span["end"]))
            for i, raw in enumerate(frames):
                pixels = np.frombuffer(raw, np.uint8).reshape(height, width, 3)
                boxes = [box for tile in TILES for box in _faces_in(landmarker, pixels, tile)]
                t = round(span["start"] + i / FPS, 3)
                samples.append({"t": t, "boxes": [asdict(box) for box in boxes]})
            emit("progress", stage="camfind", pct=round(100 * (n + 1) / len(spans)))
    Path(out_path).write_text(json.dumps({"spans": spans, "samples": samples}), "utf-8")
