import master as _disc


def _hundredths(track, edge):
    return (_disc._instant(track, edge) + 5) // 10


def _stamp(units):
    seconds, fraction = divmod(units, 100)
    return f"{seconds // 60:02}:{seconds % 60:02}.{fraction:02}"


def cue_label(track, edge):
    return _stamp(_hundredths(track, edge))


def duration(track, include_count):
    first = _hundredths(track, "in" if include_count else "music")
    last = _hundredths(track, "out")
    return _stamp(last - first)


def has_count_in(track):
    return _hundredths(track, "in") < _hundredths(track, "music")
