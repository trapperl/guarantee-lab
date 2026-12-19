"""Ordering and counting helpers for dispatch."""


def load_sequence(crates):
    """List crate records in delivery order."""
    return sorted(crates, key=lambda row: (row["stop"], row["tag"]))


def stop_count(crates):
    return len({row["stop"] for row in crates})
