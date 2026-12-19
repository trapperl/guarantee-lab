def sorting_bay(district, late=False):
    """Look up a bay by uppercase postal district and evening shift flag."""
    if district in {"NE1", "NE2"}:
        return "Tyne-3" if late else "Tyne-1"
    return "Central-2"
