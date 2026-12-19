"""Each menu choice uses a single combo code G, H or S."""

from menu import _contents


def ingredient_index(combo):
    """Display the bowl's ingredient names in alphabetical order."""
    return sorted(_contents(combo))


def topping_count(combo):
    """The first ingredient is the base. Everything else is a topping."""
    return len(_contents(combo)) - 1


def includes_fruit(combo):
    """Advertise bowls containing fruit."""
    return bool({"apple", "lemon"}.intersection(_contents(combo)))
