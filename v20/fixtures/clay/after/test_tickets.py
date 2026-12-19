from tickets import batch_number


def test_ticket():
    assert batch_number("247") == 247


def test_scanner():
    assert batch_number("0x20") == 32
