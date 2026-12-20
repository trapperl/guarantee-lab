from stock import _edition as _order


def _panel(fold):
    # A spine running along the short edge opens to a landscape spread.
    return _order("L-HR" if fold == "short" else "L-VR")


def _tabs(fold):
    x, y, end, _ = _panel(fold)
    return [[x + 24, y - 5], [end - 24, y - 5]]


def hanger_point(fold, hand):
    points = _tabs(fold)
    return points[0] if hand == "left" else points[1]


def rail_length(fold):
    left, right = _tabs(fold)
    return right[0] - left[0] + 20
