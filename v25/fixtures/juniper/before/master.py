from transport import milliseconds as _time


# Index 01 and the length of the preceding count-in, in sectors.
_TRACKS = [
    [150, 150], [13012, 75], [23888, 0],
    [35241, 150], [44600, 0], [60578, 225],
]
_LEAD_OUT = 72710


def _mark(track, edge):
    start, count = _TRACKS[track - 1]
    if edge == "in":
        return start - count
    if edge == "out":
        if track == len(_TRACKS):
            return _LEAD_OUT
        following, pause = _TRACKS[track]
        return following - pause
    return start


def _instant(track, edge):
    return _time(_mark(track, edge))
