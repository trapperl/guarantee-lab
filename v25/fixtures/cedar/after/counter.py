import inventory as _roll


def _pair(booklet, leaf):
    start = (booklet - 1) * 2
    return _roll._location("pit", start + (1 if leaf == "guest" else 0))


def coupon(booklet, leaf):
    return "Admit one / " + _pair(booklet, leaf)


def queue_gate(booklet):
    row = _pair(booklet, "host").split("-")[1]
    return "garden" if row in "ABC" else "street"
