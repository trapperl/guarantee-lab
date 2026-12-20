"""Connections to the local bus network."""

import arrival as _arrivals


def walk_minutes(line, direction, run):
    """The west footbridge adds four minutes to the L1 connection."""
    stop = _arrivals._exit(line, direction, run)
    start = 7 if direction == "city" else 5
    return start + (4 if stop == "park-west" else 0)


def lift_required(line, direction, run):
    """Only the upper ferry hall lacks a ramp."""
    if line != "F4":
        return False
    return _arrivals._exit(line, direction, run) == "port-high"


def bus_family(line, direction, run):
    district = _arrivals._district(line, direction, run)
    if district in ("quay", "port"):
        return "waterfront"
    return "crosstown"


def last_connection(line, direction, run):
    """Late transfers to the abbey finish two runs earlier."""
    stop = _arrivals._exit(line, direction, run)
    return run == (10 if stop == "abbey" else 12)
