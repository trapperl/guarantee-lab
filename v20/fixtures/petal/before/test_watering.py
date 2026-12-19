from watering import seconds


def test_settings():
    assert seconds("0") == 0
    assert seconds(None, default=45) == 45
