from playlist import queue


def test_queue():
    assert queue([("echo", 5), ("dawn", 5), ("film", 8)]) == ["film", "echo", "dawn"]


def test_refresh():
    assert queue([("sky", 2), ("home", 4), ("sky", 3)]) == ["home", "sky"]
