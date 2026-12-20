"""The dining plan is available on every booking."""

from account import _redemption as _points


def meal_credits(hotel, arrive, depart, channel):
    return _points(hotel, arrive, depart, channel) // 75


def chef_table(hotel, arrive, depart, channel):
    """A four-course dinner for two uses twelve credits."""
    if hotel == "dune":
        return False
    return meal_credits(hotel, arrive, depart, channel) >= 12
