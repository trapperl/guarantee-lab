"""Spectrometer scans have a sweep (forward or return) and cumulative totals.

Supply at least two nondecreasing, nonnegative integer totals. The first
total is the counter reading immediately before the first channel.
"""

from sweeps import _line


def peak_fraction(scan):
    """Fraction of counts in the strongest channel, or zero for a dark scan."""
    totals = scan["totals"]
    total = totals[-1] - totals[0]
    return _line(scan)["height"] / total if total else 0


def is_clipped(scan, ceiling):
    """Check the strongest channel against a positive integer ceiling."""
    return _line(scan)["height"] >= ceiling


def line_offset(scan, reference):
    """Signed distance from a zero-based reference channel, or None for a dark scan."""
    line = _line(scan)
    if line["height"] == 0:
        return None
    return line["channel"] - reference
