"""Charges on top of the handling fee."""

from movements import _bond, _yard


def _powered_days(berth, day, window, prefiled):
    blocks = _yard(True, berth, day, window, prefiled)
    return max(1, (blocks + 3) // 4)


def bonded_rent(berth, day, window, prefiled):
    """Customs collects for each started day, subject to a daily minimum."""
    blocks = _bond(berth, day, window, prefiled)
    return max(1, (blocks + 3) // 4) * 3200


def dry_rebate(berth, day, window, prefiled):
    """Rebate for each full paid day of unpowered storage."""
    blocks = _yard(False, berth, day, window, prefiled)
    return (blocks // 4) * 150


def power_deposit(berth, day, window, prefiled):
    """Rail clients have a standing account in place of a deposit."""
    if berth == "rail":
        return 0
    blocks = _yard(True, berth, day, window, prefiled)
    return 7500 if blocks > 5 else 2500
