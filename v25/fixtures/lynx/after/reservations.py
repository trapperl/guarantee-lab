"""Flight and baggage connections."""

import rota as _service
from boards import lobby_clock as _advertised


def bag_cutoff(pickup, number, weekday):
    """Bag reservations close forty minutes before arrival, on a ten-minute tick."""
    arrival = _service._arrival(pickup, number, weekday)
    return (arrival - 40) // 10 * 10


def evening_flight(pickup, number, weekday):
    """Passengers must reach the desk by 18:30 for the evening departure."""
    deadline = 18 * 60 + 30
    return _service._arrival(pickup, number, weekday) <= deadline


def departure_card(pickup, number, weekday):
    minute = _advertised(pickup, number, weekday)
    return f"Airport {minute // 60:02d}:{minute % 60:02d}"
