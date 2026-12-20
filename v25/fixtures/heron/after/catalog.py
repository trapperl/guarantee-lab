"""Rates after channel and long-stay discounts."""

_RACK = {"lake": 7350, "dune": 12400, "park": 9600, "hill": 15800}
_SHARE = {"direct": 100, "club": 87, "agent": 93}


def _nights(arrive, depart):
    return (depart - arrive) % 7 or 7


def _nightly(hotel, nights, channel):
    cents = _RACK[hotel] * _SHARE[channel] // 100
    if nights >= 5:
        cents = cents * 90 // 100
    return cents
