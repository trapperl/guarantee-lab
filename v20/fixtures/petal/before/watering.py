def seconds(reading, default=30):
    if reading is None:
        return default
    return int(reading)
