"""Identifiers for digitised museum holdings."""


def shelf_mark(code):
    """Canonicalise a collection prefix and its numeric item number."""
    prefix, number = code.strip().split("/")
    return f"{prefix.upper()}-{int(number):05d}"


def catalogue_link(code):
    """Return the relative catalogue link for a physical item."""
    return "/objects/" + shelf_mark(code)
