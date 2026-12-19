"""Display times for the pottery studio's booking board."""

import kiln


def _opening_time(start, finish):
    hours, minutes = map(int, start.split(":"))
    return (60 * hours + minutes + kiln.cycle_minutes(finish)) % 1440


def unload_at(start, finish):
    """Show the earliest unloading time on a 24-hour clock.

    For a morning load, call unload_at("08:30", "celadon").
    """
    hour, minute = divmod(_opening_time(start, finish), 60)
    return f"{hour:02d}:{minute:02d}"


def fits_slot(finish, available):
    """Check whether a firing fits in the available minutes."""
    return kiln.cycle_minutes(finish) <= available
