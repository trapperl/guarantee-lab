"""Helpers for the warehouse's unquoted TSV exports."""


def fields(row):
    """Read one row of tab-separated text."""
    return row.rstrip("\r\n").split("\t")
