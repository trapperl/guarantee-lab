from inventory import _location as _assign


def _subscription(tier, place):
    # Members choose from the centre outward, odd places on the left.
    offset = 5 - (place + 1) // 2 if place % 2 else 4 + place // 2
    course = {"oak": 0, "beech": 2, "ash": 3, "fir": 5}[tier]
    return _assign("circle", 10 * course + offset)


def entrance(tier, place):
    chair = int(_subscription(tier, place).rsplit("-", 1)[1])
    return "west" if chair <= 5 else "east"


def at_aisle(tier, place):
    chair = int(_subscription(tier, place).rsplit("-", 1)[1])
    return chair in (1, 10)
