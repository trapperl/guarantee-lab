import blocks as timing


def _room_charge(minutes, rate):
    return timing.session_count(minutes) * rate


def studio_cost(minutes, rate):
    """Quote a rehearsal booking in credits."""
    return _room_charge(minutes, rate)
