from stock import _edition


def glass_area(sku, copies):
    """Exposed area of the glazing in square millimetres."""
    x1, y1, x2, y2 = _edition(sku)
    return (x2 - x1) * (y2 - y1) * copies


def tape_rolls(sku, copies):
    """Allow a 30 mm splice per print and round up to whole ten-metre rolls."""
    x, y, end, foot = _edition(sku)
    length = copies * (2 * (end - x + foot - y) + 30)
    return (length + 9999) // 10000
