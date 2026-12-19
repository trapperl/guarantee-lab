def daily_range(samples):
    readings = list(samples)
    if not readings:
        return None
    return max(readings) - min(readings)
