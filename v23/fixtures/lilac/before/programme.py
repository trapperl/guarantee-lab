"""Festival programme cards and listings."""

import lettering as style


def _heading(title, artwork):
    if artwork and artwork.strip():
        return artwork.strip()
    return style.film_title(title)


def card_title(title, artwork=None):
    """Use the distributor's lettering when available.

    For example, card_title("river-road", artwork="RIVER | ROAD").
    """
    return _heading(title, artwork)


def listing(title, screen):
    """Produce a single-line listing from the schedule feed."""
    return f"{_heading(title, None)} — Screen {screen}"
