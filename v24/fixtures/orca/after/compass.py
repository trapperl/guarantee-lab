def octant(ticks):
    """Nearest compass point, numbered clockwise from north.

    Bearings use integer half-degrees from 0 through 719.
    """
    return ((ticks + 45) // 90) % 8
