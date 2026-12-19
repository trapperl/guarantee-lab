from bursts import group_events


def test_walk():
    assert group_events([4, 9, 20, 55, 57]) == [[4, 9, 20], [55, 57]]


def test_no_frames():
    assert group_events([]) == []


def test_camera_restart():
    assert group_events([4, 9, None, 11]) == [[4, 9], [11]]
