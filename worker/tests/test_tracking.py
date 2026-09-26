import pytest

from snipster_worker.tracking import Box, Detection, iou, shot_index, track_faces


def det(t: float, x: float, y: float = 0.2) -> Detection:
    return Detection(t=t, box=Box(x, y, 0.2, 0.3), jaw_open=0.1, smile=0.0, surprise=0.0)


def frames(times: list[float], xs: list[float]) -> list[list[Detection]]:
    return [[det(t, x) for x in xs] for t in times]


def test_iou_of_identical_and_disjoint_boxes() -> None:
    box = Box(0.1, 0.1, 0.2, 0.2)
    assert iou(box, box) == pytest.approx(1.0)
    assert iou(box, Box(0.6, 0.6, 0.2, 0.2)) == 0.0


def test_shot_index_finds_the_shot_containing_a_time() -> None:
    assert [shot_index(t, [0.0, 10.0, 20.0]) for t in (0.0, 9.9, 10.0, 25.0)] == [0, 0, 1, 2]


def test_two_side_by_side_faces_become_two_tracks() -> None:
    tracks = track_faces(frames([0.0, 0.2, 0.4, 0.6], [0.1, 0.6]), [0.0])
    assert len(tracks) == 2
    assert all(len(track.samples) == 4 for track in tracks)


def test_a_face_that_drifts_slightly_stays_one_track() -> None:
    drifting = [[det(i * 0.2, 0.1 + i * 0.01)] for i in range(10)]
    assert len(track_faces(drifting, [0.0])) == 1


def test_tracks_restart_at_a_camera_cut() -> None:
    tracks = track_faces(frames([0.0, 0.2, 0.4, 0.6, 0.8, 1.0], [0.1]), [0.0, 0.5])
    assert [track.shot for track in tracks] == [0, 1]


def test_a_gap_longer_than_one_second_starts_a_new_track() -> None:
    tracks = track_faces(frames([0.0, 0.2, 0.4, 2.0, 2.2, 2.4], [0.1]), [0.0])
    assert len(tracks) == 2


def test_faces_seen_in_fewer_than_three_frames_are_dropped() -> None:
    assert track_faces(frames([0.0, 0.2], [0.1]), [0.0]) == []
