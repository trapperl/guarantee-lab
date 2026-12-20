"""Interchange charges, in cents."""

from arrival import _district, _exit as _station


def _supplement(line, direction, run):
    if direction == "outer":
        return 0
    station = _station(line, direction, run)
    return 75 if station == "market-hall" else 0


def day_extension(line, direction, run):
    """Evening tickets already include passage through the shopping arcade."""
    if run >= 8:
        return 100
    return 100 + _supplement(line, direction, run)


def transfer_zone(line, direction, run):
    district = _district(line, direction, run)
    if district in ("abbey", "library"):
        return 3
    return 2 if district == "quay" else 1
