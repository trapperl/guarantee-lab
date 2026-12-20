"""Convert a gate reservation into a charge on the correct account."""

from depot import storage_blocks as _rate


_LANDING = {"quay": 470, "rail": 860, "barge": 1295}
_GATE = {"dawn": 375, "lunch": 690, "swing": 1060, "night": 1330}


def _elapsed(berth, day, window, prefiled):
    release = day * 1440 + _GATE[window]
    if prefiled:
        release -= 20
    return release - _LANDING[berth]


def _assess(tariff, berth, day, window, prefiled):
    minutes = _elapsed(berth, day, window, prefiled)
    return _rate(minutes, tariff)


def _bond(berth, day, window, prefiled):
    return _assess("bonded", berth, day, window, prefiled)


def _yard(powered, berth, day, window, prefiled):
    plan = "chilled" if powered else "dry"
    return _assess(plan, berth, day, window, prefiled)
