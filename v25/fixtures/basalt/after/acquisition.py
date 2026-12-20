"""Convert instrument readings to race times."""

from clockbook import hundredths as _score


def _elapsed(start, end, modulus, frequency, correction=0):
    distance = end - start
    if distance < 0:
        distance += modulus
    return _score(distance + correction, frequency)


def _gate(start, stop, offset):
    return _elapsed(start, stop, 65536, 200, offset)


def _frame(code):
    second, index = code.split("+")
    return 400 * int(second) + int(index)


def _camera(opening, closing):
    return _elapsed(_frame(opening), _frame(closing), 60 * 400, 400)


def _net(marks, leg, hold):
    return _score(marks[leg] - marks[leg - 1] - hold, 1000)


def _strip(reading):
    second, line = reading
    return _score(second * 2000 + line, 2000)
