from headings import _drawer as _file_card


def drawer_label(card):
    """Drawers span pairs A–B, C–D, and so on."""
    first = _file_card(card)[0].upper()
    start = ord(first) - (ord(first) - ord("A")) % 2
    return chr(start) + "-" + chr(start + 1)


def card_height(card):
    """One line for a heading, then three words per line."""
    count = len(_file_card(card).split())
    return 1 + (count + 2) // 3
