from stock import _edition as _mat


def _image(sku, divisor):
    x, y, end, foot = _mat(sku)
    return [x // divisor, y // divisor, (end - x) // divisor, (foot - y) // divisor]


def overlay(sku, view):
    if view == "art":
        _, _, width, height = _image(sku, 1)
        return [0, 0, width, height]
    return _image(sku, 2)


def crop_ratio(sku):
    """Visible width per 100 units of height."""
    _, _, width, height = _image(sku, 1)
    return 100 * width // height
