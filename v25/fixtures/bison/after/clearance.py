"""Decisions for the gatehouse and customs desk."""

import movements as _moves


def priority_gate(berth, day, window, prefiled):
    """Short-stay dry loads with papers on file can use the bypass."""
    if not prefiled or window == "night":
        return False
    return _moves._yard(False, berth, day, window, prefiled) <= 2


def seal_review(berth, day, window, prefiled):
    """Refer bonded imports with an expired temporary seal."""
    if prefiled:
        return "electronic"
    blocks = _moves._bond(berth, day, window, prefiled)
    return "inspect" if blocks >= 12 else "accept"


def extended_pass(berth, day, window, prefiled):
    """Dry loads need a second pass from the eighth block onward."""
    blocks = _moves._yard(False, berth, day, window, prefiled)
    return blocks >= 8
