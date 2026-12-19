"""Names used in festival programmes."""


def short_credit(given, family):
    """Use initials for given names and retain the full family name."""
    parts = given.replace("-", " ").split()
    initials = " ".join(word[0].upper() + "." for word in parts)
    return (initials + " " + family).strip()


def index_line(given, family, page):
    """Format one line for the printed artist index."""
    return f"{short_credit(given, family)} · {page}"
