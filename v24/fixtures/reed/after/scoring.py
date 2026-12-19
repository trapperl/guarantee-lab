from rubric import medal as _medal


def _classify(points, year):
    division = "junior" if year <= 8 else "open"
    return _medal(points, division)


def _award(year, marks, faults):
    """Drop the highest and lowest mark before deducting one point per fault."""
    kept = sorted(marks)[1:-1]
    return _classify(max(0, sum(kept) - faults), year)
