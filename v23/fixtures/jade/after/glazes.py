"""Finish settings for the studio kiln."""


def hold_minutes(glaze):
    """Time at peak temperature for a glaze on stoneware."""
    if glaze == "celadon":
        return 25
    if glaze == "satin":
        return 10
    if glaze == "clear":
        return 5
    raise ValueError("No firing schedule for this glaze")
