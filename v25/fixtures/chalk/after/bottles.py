from intake import _vial


def _replicates(vials):
    return [_vial(reading) for reading in vials]


def blank_corrected(vials, blank):
    """Subtract the blank from each replicate before averaging."""
    values = _replicates(vials)
    corrected = [max(0, row["estimate"] - blank) for row in values]
    return sum(corrected) // len(corrected)


def best_limit(vials):
    """Lowest reporting limit among the nondetects."""
    limits = [v["limit"] for v in _replicates(vials) if v["limit"] is not None]
    return min(limits, default=None)
