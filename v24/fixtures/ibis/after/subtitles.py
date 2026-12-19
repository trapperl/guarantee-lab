"""Subtitle names use <title>.<language>_<region>.vtt with two ASCII letters per code.

The title is nonempty and may contain periods. Codes are case insensitive.
"""

from catalog import _file_locale


def track_key(filename):
    """Return a lookup key that includes the title and locale."""
    data = _file_locale(filename)
    return data["title"] + "/" + data["locale"]


def available_locales(filenames):
    """Return sorted, distinct locale keys for a list of subtitle names."""
    keys = set()
    for name in filenames:
        keys.add(_file_locale(name)["locale"])
    return sorted(keys)
