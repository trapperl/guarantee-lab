from acquisition import _gate as _result


def race_card(start, stop, offset):
    """Print the official time for the athlete."""
    minutes, rest = divmod(_result(start, stop, offset), 6000)
    return f"{minutes:02}:{rest // 100:02}.{rest % 100:02}"


def practice_block(start, stop, offset):
    """Select the five-second training block starting at or below the result."""
    return _result(start, stop, offset) // 500 * 5
