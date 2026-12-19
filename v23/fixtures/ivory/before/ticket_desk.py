"""Quotes for an adult travelling on the harbour ferry."""

import pier_fees


def _fare(product, cycle):
    if product == "day":
        return 14
    if product == "single":
        return 5 + pier_fees.cycle_supplement(cycle)
    raise ValueError("Unknown ticket type")


def quote(product, cycle="none"):
    """Quote a ticket in pounds. A day ticket includes carriage of one cycle.

    Example for a rider on a tandem: quote("day", "tandem").
    """
    return _fare(product, cycle)


def return_fare(cycle="none"):
    """Price two individual crossings for the same rider."""
    return 2 * _fare("single", cycle)
