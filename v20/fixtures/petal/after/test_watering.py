from watering import seconds


def test_settings():
    assert seconds("0") == 0
    assert seconds(None, default=45) == 45


def test_minutes():
    assert seconds("3m") == 180
