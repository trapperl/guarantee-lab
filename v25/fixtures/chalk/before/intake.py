from analytes import interpret as _decode


def _fixed(magnitude, places, limited, unit):
    base = 10 ** places
    whole, tail = divmod(magnitude, base)
    text = f"{whole}.{tail:0{places}d}"
    return _decode("<" + text if limited else text, unit)


def _field(reading):
    if reading is None:
        return None
    return _fixed(abs(reading), 3, reading < 0, "mg/L")


def _bench(code):
    if code == "-":
        return _decode(code, "ug/L")
    return _fixed(int(code[1:]), 2, code[0] == "L", "ug/L")


def _vial(reading):
    raw, limit, factor = reading
    if raw < limit:
        return _decode("<" + str(limit * factor), "ng/L")
    return _decode(str(raw * factor), "ng/L")
