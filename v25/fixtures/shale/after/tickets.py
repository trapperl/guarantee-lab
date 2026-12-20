from blanks import dimensions as _size


def _measure(opening, lips, clearance):
    left, top, right, bottom = lips
    margins = [left + right, top + bottom]
    if clearance:
        margins = [edge - 2 * clearance for edge in margins]
    return _size(opening[0], opening[1], margins)


def _panel(job):
    opening, lips, gap = job
    return _measure(opening, lips, gap)


def _padded(job, pad):
    x, y = _panel(job)
    return [x + 2 * pad, y + 2 * pad]
