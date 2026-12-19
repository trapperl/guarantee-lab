def medal(points, division):
    """Return a medal for 0 to 30 points in the junior or open division."""
    gold = {"junior": 24, "open": 27}[division]
    if points >= gold:
        return "gold"
    if points >= 21:
        return "silver"
    if points >= 18:
        return "bronze"
    return "none"
