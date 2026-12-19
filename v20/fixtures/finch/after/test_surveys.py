from surveys import select_minutes


def test_daylight():
    assert select_minutes([110, 109, 115], 109, 115) == [110, 109]


def test_overnight():
    assert select_minutes([1380, 80, 0, 45], 1380, 45) == [1380, 0]
