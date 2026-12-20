import tickets as desk


def _pick(job, bays):
    x, y = desk._panel(job)
    for index, bay in enumerate(bays, 1):
        width, depth = bay
        if x <= width and y <= depth:
            return index
        if y <= width and x <= depth:
            return index
    return None


def first_bay(job, bays):
    """Return the preferred bay, or null if the job is oversize."""
    return _pick(job, bays)


def label_stock(job):
    """Compact panels take narrow labels."""
    sides = desk._panel(job)
    if max(sides) < 500:
        return "small"
    if min(sides) < 200:
        return "strip"
    return "regular"
