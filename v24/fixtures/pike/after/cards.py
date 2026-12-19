"""French practice cards use a nonempty lowercase a-z noun and article le, la, elided or none.

Styles are print and plain. The plain version is used for keyboard drills.
"""

from phrases import _card_words


def drill_prompt(card):
    """Show the first word in the keyboard exercise."""
    return _card_words(card, "plain")[0]


def index_letter(card, style):
    """Choose the alphabetical divider for the displayed phrase."""
    return _card_words(card, style)[0][0]


def word_count(card, style):
    """Report the number of words on the displayed card."""
    return len(_card_words(card, style))
