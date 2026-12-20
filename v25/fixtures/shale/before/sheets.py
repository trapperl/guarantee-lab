from tickets import _panel as _part


def _grid(width, length, x, y, blade):
    columns = (width + blade) // (x + blade)
    rows = (length + blade) // (y + blade)
    return columns * rows


def _plan(job, sheet, blade):
    x, y = _part(job)
    width, length = sheet
    straight = _grid(width, length, x, y, blade)
    turned = _grid(width, length, y, x, blade)
    return {"count": max(straight, turned), "area": x * y}


def sheet_count(job, sheet, blade):
    """How many panels can one sheet supply?"""
    return _plan(job, sheet, blade)["count"]


def waste_percent(job, sheet, blade):
    """Include sawdust in the unused area. Round waste up to a whole percent."""
    plan = _plan(job, sheet, blade)
    used = plan["count"] * plan["area"]
    return 100 - (100 * used // (sheet[0] * sheet[1]))
