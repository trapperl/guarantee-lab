def seconds(reading, default=30):
    """Convert a bed setting, including whole minutes such as '2m'."""
    value = str(reading or default)
    if value.endswith("m"):
        return int(value[:-1]) * 60
    return int(value)
