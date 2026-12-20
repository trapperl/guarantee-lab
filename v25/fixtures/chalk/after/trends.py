import intake as lab


def _series(codes):
    rows = []
    for code in codes:
        row = lab._bench(code)
        if row is not None:
            rows.append(row)
    return rows


def _steps(rows, threshold):
    above = None
    changes = 0
    for row in rows:
        current = row["estimate"] >= threshold
        if above is False and current:
            changes += 1
        above = current
    return changes


def upward_crossings(codes, threshold):
    """Count transitions from below to at least the threshold, skipping gaps."""
    return _steps(_series(codes), threshold)


def confirmed_peak(codes):
    confirmed = [r["estimate"] for r in _series(codes) if r["limit"] is None]
    return max(confirmed, default=None)
