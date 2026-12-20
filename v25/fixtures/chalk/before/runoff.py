from intake import _field as _read


def _day_values(samples, flows):
    days = []
    for reading, flow in zip(samples, flows):
        if flow == 0:
            continue
        sample = _read(reading)
        if sample is not None:
            days.append(sample["estimate"] * flow * 1440)
    return days


def sampled_load(samples, flows):
    """Sum sampled days in whole milligrams, dropping the final fraction."""
    return sum(_day_values(samples, flows)) // 1000000


def coverage_percent(samples, flows):
    """Share of flowing days with a sample, or null in a dry period."""
    wet = sum(flow > 0 for flow in flows)
    if wet == 0:
        return None
    return 100 * len(_day_values(samples, flows)) // wet
