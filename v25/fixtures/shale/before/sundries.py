from tickets import _panel


def _loop(job, overlap):
    a, b = _panel(job)
    return 2 * (a + b) + overlap


def tape_yield(job, reel, overlap):
    """Complete perimeter wraps per reel."""
    return reel // _loop(job, overlap)


def wire_length(job):
    """Hanging wire runs along the short edge with 60 mm for each end."""
    x, y = _panel(job)
    if y < x:
        x = y
    return x + 120
