def finish_points(place):
    """Return the award for a positive, one-based finishing position."""
    scale = [10, 8, 6, 5, 2, 1]
    return scale[place - 1] if place <= len(scale) else 0
