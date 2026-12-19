"""Timing for a full firing cycle, in minutes."""

from glazes import hold_minutes as soak

RAMP = 360
COOL = 480


def cycle_minutes(finish):
    """Measure one run from switch-on to safe opening."""
    return RAMP + soak(finish) + COOL


def shutdown_minutes(finish):
    """Elapsed time until heating stops."""
    return RAMP + soak(finish)
