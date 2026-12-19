from pressure import format_kpa, parse_sample as decode


def _read_line(line):
    if not line.isascii():
        return None
    gauge, comma, sample = line.rstrip("\r\n").partition(",")
    if not comma or not gauge:
        return None
    try:
        return gauge, decode(sample)
    except ValueError:
        return None


def panel_rows(lines):
    rows = []
    for line in lines:
        entry = _read_line(line)
        if entry is not None:
            gauge, tenths = entry
            rows.append(f"{gauge}  {format_kpa(tenths)}")
    return rows
