"""Official conversion for the club's digital timers."""


def hundredths(ticks, frequency):
    if frequency not in (200, 400, 1000, 2000) or not 0 <= ticks <= 3600 * frequency:
        raise ValueError("unsupported clock or interval")
    whole, tail = divmod(100 * ticks, frequency)
    return whole + int(2 * tail > frequency or (2 * tail == frequency and whole % 2 == 1))
