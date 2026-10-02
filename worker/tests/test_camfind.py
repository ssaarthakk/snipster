import pytest

from snipster_worker.camfind import to_frame
from snipster_worker.tracking import Box


def test_a_face_in_the_bottom_left_tile_maps_back_to_the_whole_frame() -> None:
    # The bottom-left tile covers x 0 to 0.4 and y 0.45 to 1 of the frame.
    box = to_frame(Box(0.25, 0.66, 0.135, 0.198), (0.0, 0.45, 0.4, 1.0))
    assert (box.x, box.y, box.w, box.h) == pytest.approx((0.1, 0.813, 0.054, 0.1089))
