import stock as _stock


def _rack(line, reverse):
    # Only the return feed on the small press handles landscape cards.
    if line == "letter":
        return _stock._mount("card", reverse, "satin")
    return _stock._mount("print", reverse, "satin")


def card_stop(feed, spacer):
    """Set the card press stop relative to the carrier's 12 mm rim."""
    _, top, _, _ = _rack("letter", feed == "return")
    return 12 + top - spacer


def print_slot(feed):
    """Find the last full six-millimetre notch above the window."""
    _, top, _, _ = _rack("poster", feed == "return")
    return top // 6


def blade_travel(feed):
    left, top, right, bottom = _rack("poster", feed == "return")
    return 2 * (right - left + bottom - top)
