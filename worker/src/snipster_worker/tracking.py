"""Face tracks within each shot: greedy IoU matching between sampled frames (pure, no ML)."""

from bisect import bisect_right
from dataclasses import dataclass, field

MIN_IOU = 0.3
MAX_GAP_S = 1.0
# Tracks shorter than this are detector noise (a face seen in one or two frames).
MIN_SAMPLES = 3


@dataclass(frozen=True)
class Box:
    x: float
    y: float
    w: float
    h: float


@dataclass(frozen=True)
class Detection:
    t: float
    box: Box
    jaw_open: float
    smile: float
    surprise: float


@dataclass
class Track:
    shot: int
    samples: list[Detection] = field(default_factory=lambda: [])


def iou(a: Box, b: Box) -> float:
    left, right = max(a.x, b.x), min(a.x + a.w, b.x + b.w)
    top, bottom = max(a.y, b.y), min(a.y + a.h, b.y + b.h)
    inter = max(0.0, right - left) * max(0.0, bottom - top)
    union = a.w * a.h + b.w * b.h - inter
    return inter / union if union > 0 else 0.0


def shot_index(t: float, shot_starts: list[float]) -> int:
    return max(0, bisect_right(shot_starts, t) - 1)


def _match(open_tracks: list[Track], detections: list[Detection]) -> dict[int, Track]:
    """Best IoU pairs first; each track and each detection is used at most once."""
    pairs = sorted(
        (
            (iou(track.samples[-1].box, det.box), d, t)
            for t, track in enumerate(open_tracks)
            for d, det in enumerate(detections)
        ),
        reverse=True,
    )
    matched: dict[int, Track] = {}
    used_tracks: set[int] = set()
    for score, d, t in pairs:
        if score >= MIN_IOU and d not in matched and t not in used_tracks:
            matched[d] = open_tracks[t]
            used_tracks.add(t)
    return matched


def track_faces(frames: list[list[Detection]], shot_starts: list[float]) -> list[Track]:
    """`frames` holds the detections of each sampled frame, in time order."""
    tracks: list[Track] = []
    for detections in frames:
        if not detections:
            continue
        t = detections[0].t
        shot = shot_index(t, shot_starts)
        open_tracks = [
            track for track in tracks if track.shot == shot and t - track.samples[-1].t <= MAX_GAP_S
        ]
        matched = _match(open_tracks, detections)
        for d, det in enumerate(detections):
            track = matched.get(d)
            if track is None:
                track = Track(shot=shot)
                tracks.append(track)
            track.samples.append(det)
    return [track for track in tracks if len(track.samples) >= MIN_SAMPLES]
