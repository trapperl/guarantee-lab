"""Coordinate parking and baggage at the terminal."""

from rota import _running, _arrival


def _bank(pickup, number, weekday):
    minute = _arrival(pickup, number, weekday)
    return minute // 15


def bay_number(pickup, number, weekday):
    """Rotate arrivals across three bays at each change of quarter."""
    return 1 + _bank(pickup, number, weekday) % 3


def cart_reservation(pickup, number, weekday):
    """Reserve the cart for the whole journey in ten-minute units."""
    duration = _running(pickup, number, weekday)
    return (duration + 9) // 10
