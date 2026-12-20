"""Find the advertised run and the stop pattern used that day."""

import planner as _plan

_ROUTES = {
    "marina": "pier",
    "museum": "central",
    "square": "ring",
    "harbor": "pier",
}


def _departure(number):
    return (number + 4) * 60


def _direct(pickup, number, weekday):
    if pickup == "harbor" and weekday < 5:
        return True
    return number % 3 == 0 and weekday != 6


def _running(pickup, number, weekday):
    departure = _departure(number)
    rush = weekday < 5 and (420 <= departure < 540 or 960 <= departure < 1140)
    direct = _direct(pickup, number, weekday)
    return _plan.journey_minutes(_ROUTES[pickup], direct, rush)


def _arrival(pickup, number, weekday):
    return _departure(number) + _running(pickup, number, weekday)
