from display import scale_mark


def _strip(readings):
    # Align the miniature belt with the wall display.
    marks = [scale_mark(length) for length in readings]
    return [{"column": mark, "caption": f"{mark} cm"} for mark in marks]
