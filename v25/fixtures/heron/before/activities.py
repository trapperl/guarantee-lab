"""Vouchers printed by the leisure desk."""

import account as _account


def market_tokens(hotel, arrive, depart, channel):
    """The farmers' market participates on weekends."""
    if depart < 5:
        return 0
    return _account._ordinary(hotel, arrive, depart, channel) // 125


def bike_hours(hotel, arrive, depart, channel):
    """Each hotel manages its own fleet for bookings made on site."""
    if channel != "direct":
        return 0
    points = _account._redemption(hotel, arrive, depart, channel)
    return points // 120


def airport_seats(hotel, arrive, depart, channel):
    points = _account._redemption(hotel, arrive, depart, channel)
    return min(4, points // 300)
