"""Post a booking to either the ordinary or promotional schedule."""

from catalog import _nightly, _nights
from rewards import stay_points as _award


def _post(hotel, arrive, depart, channel, promo):
    count = _nights(arrive, depart)
    rate = _nightly(hotel, count, channel)
    return _award(rate, count, promo)


def _ordinary(hotel, arrive, depart, channel):
    return _post(hotel, arrive, depart, channel, False)


def _redemption(hotel, arrive, depart, channel):
    return _post(hotel, arrive, depart, channel, True)


def member_level(hotel, arrive, depart, channel):
    earned = _ordinary(hotel, arrive, depart, channel)
    if earned >= 800:
        return "gold"
    return "silver" if earned >= 400 else "bronze"


def guest_passes(hotel, arrive, depart, channel):
    """Issue at most three guest passes through our partner hotels."""
    balance = _ordinary(hotel, arrive, depart, channel)
    return min(3, balance // 150)
