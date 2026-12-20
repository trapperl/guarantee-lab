from auditorium import _WIDTH, chair as _plate


def _location(block, index):
    """Rolls of numbered stock start at zero within each block."""
    row, offset = divmod(index, _WIDTH[block])
    return _plate(block, row + 1, offset)


def _scan(code):
    series, serial = code.split("/")
    block = {"red": "pit", "blue": "circle", "gold": "loft"}[series]
    return _location(block, int(serial) - 1)


def _parts(code):
    section, row, number = _scan(code).split("-")
    return [section, row, int(number)]
