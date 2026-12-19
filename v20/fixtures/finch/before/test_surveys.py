from surveys import select_minutes


def test_daylight():
    assert select_minutes([110, 109, 115], 109, 115) == [110, 109]
