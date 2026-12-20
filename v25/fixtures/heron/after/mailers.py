"""Messages for checkout and subsequent trips."""

from account import member_level as _level
from activities import bike_hours as _ride
from dining import meal_credits as _meals


def upgrade_offer(hotel, arrive, depart, channel):
    level = _level(hotel, arrive, depart, channel)
    if channel == "agent" or level == "bronze":
        return "standard"
    return "suite" if level == "gold" else "view"


def rental_offer(hotel, arrive, depart, channel):
    hours = _ride(hotel, arrive, depart, channel)
    if hours < 4:
        return "hourly"
    return "half day" if hours < 8 else "day"


def dining_package(hotel, arrive, depart, channel):
    credits = _meals(hotel, arrive, depart, channel)
    return "full board" if credits >= 20 else "breakfast"
