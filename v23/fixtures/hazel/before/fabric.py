"""Fabric orders for the workshop."""

from cutting import panel_length as cut_length


def _roll_usage(drop, count):
    if count < 1:
        raise ValueError("at least one panel is required")
    return cut_length(drop) * count


def order_size(drop, count):
    """Order in quarter-metre units, e.g. order_size(90, 2) for two 90 cm drops."""
    needed = _roll_usage(drop, count)
    units = (needed + 24) // 25
    return {"units": units, "centimetres": units * 25}


def offcut(drop, count, stock):
    """Return the remnant length after cutting from an existing roll."""
    needed = _roll_usage(drop, count)
    if needed > stock:
        raise ValueError("insufficient stock")
    return stock - needed
