"""School years 5–12, five integer marks from 0 to 10 and 0–3 faults."""

from scoring import _award


def ribbon_code(year, marks, faults=0):
    """Stock code to print on the volunteer's pick list."""
    codes = {"none": None, "bronze": "BR", "silver": "AG", "gold": "AU"}
    return codes[_award(year, marks, faults)]


def gets_certificate(year, marks, faults=0):
    """Medallists receive a printed certificate."""
    return _award(year, marks, faults) != "none"


def gala_invite(year, marks, faults=0):
    """The two highest medal tiers qualify for the gala."""
    return _award(year, marks, faults) in ("silver", "gold")
