from display import scale_mark


def test_belt():
    assert scale_mark(1827) == 183
    assert scale_mark(1822) == 182
