"""Utilities for reading festival programme entries."""


def parse_acts(line):
    """Extract act names from a pipe-delimited billing."""
    names = [part.strip() for part in line.split("|")]
    return sorted(name for name in names if name)
