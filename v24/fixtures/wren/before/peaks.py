def peak_index(counts):
    """Locate the strongest channel in a nonempty list of nonnegative integers."""
    start = counts.index(max(counts))
    return start
