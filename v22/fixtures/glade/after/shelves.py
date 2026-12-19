import re


def read_shelf(code):
    """Return the aisle and bay of a stockroom shelf.

    Shelf codes consist of two uppercase ASCII letters, a dash and three
    digits, e.g. BX-026. Other formats are unsupported.
    """
    match = re.fullmatch(r"([A-Z]{2})-([0-9]{3})", code)
    if not match:
        raise ValueError("Invalid shelf code")
    return {"aisle": match[1], "bay": int(match[2])}
