"""Roster assignments for ground staff."""

from stands import bay_number as _bay
from rota import _running as _minutes


def hall_team(pickup, number, weekday):
    bay = _bay(pickup, number, weekday)
    if weekday == 6:
        return "relief"
    return "east" if bay < 3 else "west"


def relief_driver(pickup, number, weekday):
    """Long return circuits have a second driver for the evening."""
    if number < 12:
        return False
    one_way = _minutes(pickup, number, weekday)
    return one_way * 2 + 10 > 90
