"""Allocate bays for a half-day of service."""

_STOPS = {
    "L1": {"city": "park", "outer": "quay"},
    "L2": {"city": "market", "outer": "abbey"},
    "F4": {"city": "port", "outer": "library"},
}
_OVERFLOW = {"park": "west", "quay": "south", "market": "hall", "port": "high"}


def _slot(line, direction, run):
    # The outer service starts half a cycle later.
    stagger = {"L1": 1, "L2": 0, "F4": 3}[line]
    offset = 2 if direction == "outer" else 0
    return (run - 1 + stagger + offset) % 4 + 1


def _platform(line, direction, run):
    stop = _STOPS[line][direction]
    bay = _slot(line, direction, run)
    if stop in _OVERFLOW and 4 <= run <= 9 and bay >= 3:
        stop = f"{stop}-{_OVERFLOW[stop]}"
        bay -= 2
    return f"{stop}-{bay:02d}"
