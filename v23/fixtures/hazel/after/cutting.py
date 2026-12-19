"""Measurements for plain curtain panels in centimetres."""


def panel_length(drop):
    """Allow for the heading and hem on one finished drop."""
    if drop <= 0:
        raise ValueError("drop must be positive")
    heading = 6
    hem = 10
    return drop + heading + hem


def cutting_list(drop, count):
    """List the length to cut for each panel."""
    return [panel_length(drop)] * count
