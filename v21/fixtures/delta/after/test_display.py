from display import scale_mark


def test_belt():
    assert scale_mark(1827) == 183
    assert scale_mark(1822) == 182


def test_cutting_desk():
    assert scale_mark(1822, ceiling=True) == 183
    assert scale_mark(230, ceiling=True) == 23
