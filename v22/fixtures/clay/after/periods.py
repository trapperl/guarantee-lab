"""Translate payroll periods into filing dates."""

from datetime import date


def period_start(key):
    """Return the opening date of a YYYY-MM payroll period."""
    year, month = key.split("-")
    if len(month) != 2 or not month.isdecimal():
        raise ValueError("expected a two-digit month")
    return date(int(year), int(month), 1).isoformat()
