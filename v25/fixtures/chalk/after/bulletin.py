import intake


def _latest(source, readings):
    reader = {"field": intake._field, "bench": intake._bench, "vial": intake._vial}[source]
    for reading in reversed(readings):
        result = reader(reading)
        if result is not None:
            return result
    return None


def headline(source, readings):
    """The public chart displays whole micrograms per litre."""
    last = _latest(source, readings)
    if last is None:
        return "no data"
    suffix = " (estimated)" if last["limit"] is not None else ""
    return str(last["estimate"] // 1000) + " ug/L" + suffix
