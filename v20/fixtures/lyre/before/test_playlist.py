from playlist import queue


def test_queue():
    assert queue([("echo", 5), ("dawn", 5), ("film", 8)]) == ["film", "echo", "dawn"]
