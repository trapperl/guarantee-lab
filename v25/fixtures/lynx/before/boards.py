"""Times shown at the hotel and the arrivals hall."""

from rota import _arrival as _eta


def lobby_clock(pickup, number, weekday):
    """Round up to the next five-minute mark."""
    minute = _eta(pickup, number, weekday)
    return 5 * ((minute + 4) // 5)


def meeting_slot(pickup, number, weekday):
    """Identify a quarter-hour pickup slot allowing 15 minutes for bags."""
    ready = _eta(pickup, number, weekday) + 15
    return ready // 15 * 15
