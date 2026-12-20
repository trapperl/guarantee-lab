from tickets import _padded


def _parcel(job, pad):
    sizes = _padded(job, pad)
    return sorted(sizes)


def tariff_band(job, pad):
    short, long = _parcel(job, pad)
    if long > 1200 or long + 2 * short > 2400:
        return "freight"
    return "standard" if long > 600 else "small"


def sleeve_code(job, pad):
    """Sizes are sold in 50 mm increments, short side first."""
    short, long = _parcel(job, pad)
    return f"{(short + 49) // 50 * 50}x{(long + 49) // 50 * 50}"
