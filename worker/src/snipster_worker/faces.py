# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode; its output is validated by Zod in core instead.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""MediaPipe FaceLandmarker on sampled frames → faces.json (tracks per shot, with blendshapes)."""

import json
import os
import subprocess
import urllib.request
from pathlib import Path

from snipster_worker.protocol import WorkerError, emit
from snipster_worker.tracking import Box, Detection, track_faces

FPS = 5
FRAME_WIDTH = 640
MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/"
    "face_landmarker/float16/latest/face_landmarker.task"
)


def model_path() -> Path:
    home = os.environ.get("SNIPSTER_HOME") or str(
        Path(os.environ.get("LOCALAPPDATA", Path.home())) / "Snipster"
    )
    path = Path(home) / "models" / "face_landmarker.task"
    if not path.exists():
        emit("log", msg=f"downloading {MODEL_URL}")
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(MODEL_URL, path)
    return path


def video_size(video: str) -> tuple[int, int]:
    probe = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "csv=p=0",
            video,
        ],
        capture_output=True,
        text=True,
        check=True,
    )
    width, height = (int(v) for v in probe.stdout.strip().split(",")[:2])
    return width, height


def _detections(result, t: float) -> list[Detection]:
    detections = []
    for landmarks, shapes in zip(result.face_landmarks, result.face_blendshapes, strict=True):
        xs, ys = [p.x for p in landmarks], [p.y for p in landmarks]
        score = {s.category_name: s.score for s in shapes}
        box = Box(min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))
        smile = (score.get("mouthSmileLeft", 0) + score.get("mouthSmileRight", 0)) / 2
        wide = (score.get("eyeWideLeft", 0) + score.get("eyeWideRight", 0)) / 2
        surprise = max(score.get("browInnerUp", 0), wide)
        detections.append(Detection(t, box, score.get("jawOpen", 0), smile, surprise))
    return detections


def read_frames(
    video: str,
    width: int,
    height: int,
    fps: float = FPS,
    span: tuple[float, float] | None = None,
):
    """Decoding with ffmpeg (GPU when available) is much faster than seeking with OpenCV.

    `span` (start, end) in seconds decodes only that part of the video.
    """
    seek = ["-ss", f"{span[0]:.3f}", "-t", f"{span[1] - span[0]:.3f}"] if span else []
    command = [
        "ffmpeg",
        "-v",
        "error",
        "-hwaccel",
        "auto",
        *seek,
        "-i",
        video,
        "-vf",
        f"fps={fps},scale={width}:{height}",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-",
    ]
    frame_bytes = width * height * 3
    with subprocess.Popen(command, stdout=subprocess.PIPE) as process:
        assert process.stdout is not None  # stdout=PIPE always creates it
        while chunk := process.stdout.read(frame_bytes):
            if len(chunk) == frame_bytes:
                yield chunk
    # A decode failure must fail the step, not produce a faces.json with no faces.
    if process.returncode != 0:
        raise WorkerError(f"ffmpeg could not decode {video} (exit {process.returncode})")


def faces(video: str, shots_path: str, out_path: str) -> None:
    import mediapipe as mp
    import numpy as np
    from mediapipe.tasks.python import BaseOptions, vision

    shots = json.loads(Path(shots_path).read_text("utf-8"))["shots"]
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(model_path())),
        running_mode=vision.RunningMode.VIDEO,
        num_faces=4,
        output_face_blendshapes=True,
    )
    source_width, source_height = video_size(video)
    width, height = FRAME_WIDTH, round(FRAME_WIDTH * source_height / source_width / 2) * 2
    frames: list[list[Detection]] = []
    with vision.FaceLandmarker.create_from_options(options) as landmarker:
        for i, raw in enumerate(read_frames(video, width, height)):
            pixels = np.frombuffer(raw, np.uint8).reshape(height, width, 3)
            image = mp.Image(image_format=mp.ImageFormat.SRGB, data=pixels)
            t = i / FPS
            frames.append(_detections(landmarker.detect_for_video(image, int(t * 1000)), t))
            if i % (FPS * 60) == 0:
                emit("progress", stage="faces", seconds=round(t))
    tracks = track_faces(frames, [shot["start"] for shot in shots])
    result = {
        "fps": FPS,
        "tracks": [
            {
                "id": f"s{track.shot}t{n}",
                "shot": track.shot,
                "samples": [_sample(d) for d in track.samples],
            }
            for n, track in enumerate(tracks)
        ],
    }
    Path(out_path).write_text(json.dumps(result), "utf-8")


def _r(value: float) -> float:
    return round(value, 3)


def _sample(d: Detection) -> dict[str, object]:
    box = {"x": _r(d.box.x), "y": _r(d.box.y), "w": _r(d.box.w), "h": _r(d.box.h)}
    return {
        "t": _r(d.t),
        "box": box,
        "jawOpen": _r(d.jaw_open),
        "smile": _r(d.smile),
        "surprise": _r(d.surprise),
    }
