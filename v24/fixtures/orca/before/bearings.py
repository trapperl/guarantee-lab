import compass

# Local corrections in half-degrees, east positive.
_CORRECTION = {"sandbar": 9, "headland": -12, "pier": 0}


def _sector(degrees, correction):
    ticks = (2 * degrees + correction) % 720
    return compass.octant(ticks)


def _station_sector(station, magnetic):
    return _sector(magnetic, _CORRECTION[station])
