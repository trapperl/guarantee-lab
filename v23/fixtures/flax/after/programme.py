"""Display labels for performances."""

import credits as names


def artist_label(given, family, billing=""):
    """Prefer the artist's requested billing when supplied."""
    if billing.strip():
        return billing.strip()
    return names.short_credit(given, family)


def playbill(title, given, family, *, billing=""):
    """Format a listing, e.g. playbill("Tides", "Eva-Lou", "West", billing="ELW")."""
    label = artist_label(given, family, billing)
    return f"{title} / {label}"


def door_sign(given, family):
    """Make a backstage sign for the performer."""
    return artist_label(given, family).upper()
