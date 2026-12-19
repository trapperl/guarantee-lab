"""Translate payroll periods into filing dates."""

from datetime import date


def period_start(key):
    """Return the opening date of a YYYY-MM payroll period."""
    year, month = key.split("-")
    return date(int(year), int(month), 1).isoformat()
