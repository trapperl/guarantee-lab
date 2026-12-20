from inventory import _parts


def reprint(code, damaged):
    if not damaged:
        return "reuse"
    section, row, number = _parts(code)
    return f"{section}{row} {number:02}"


def tariff(code):
    section, row, _ = _parts(code)
    base = {"P": 38, "C": 45, "L": 21}[section]
    return base - (4 if row in "DEF" else 0)


def team(code):
    section, row, _ = _parts(code)
    if section == "P":
        return "foyer"
    return "lower" if row in "ABC" else "upper"
