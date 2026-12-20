"""Published travel times between downtown and the terminal."""

_BASE = {"pier": 24, "ring": 34, "central": 26}


def journey_minutes(corridor, express, rush):
    """Return minutes to the airport including stops and congestion."""
    minutes = _BASE[corridor]
    if not express:
        minutes += 10 if corridor == "pier" else 8
    if rush:
        minutes += 15
    return minutes
