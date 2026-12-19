def indicator(reading: int, threshold: int) -> int:
    """Return a one-byte activation flag."""
    if reading > threshold:
        return 1
    return 0
