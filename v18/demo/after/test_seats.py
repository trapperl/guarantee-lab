from seats import reserve

def test_group():
    assert reserve(5, 3) == 3
    assert reserve(5, 7) == 0
