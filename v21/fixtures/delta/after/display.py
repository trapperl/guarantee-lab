import math


def scale_mark(millimetres, *, ceiling=False):
    """Convert the integer encoder reading to a display tick."""
    centimetres = millimetres / 10
    if ceiling:
        return math.ceil(centimetres)
    return round(centimetres)
