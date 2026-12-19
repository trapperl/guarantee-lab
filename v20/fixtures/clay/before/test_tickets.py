from tickets import batch_number


def test_ticket():
    assert batch_number("247") == 247
