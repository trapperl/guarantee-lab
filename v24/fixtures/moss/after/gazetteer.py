def station_name(code, style="full"):
    """Resolve a published station code in full or compact style."""
    if style == "compact":
        return {"CT": "Ctr", "LK": "Lake", "MR": "Mill", "PR": "Park"}[code]
    if style != "full":
        raise ValueError("Unknown station name style")
    names = {"CT": "Central", "LK": "Lake End", "MR": "Mill Road", "PR": "Park"}
    return names[code]
