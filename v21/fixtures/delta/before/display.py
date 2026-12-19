def scale_mark(millimetres):
    """Convert the integer encoder reading to a display tick."""
    return (millimetres + 5) // 10
