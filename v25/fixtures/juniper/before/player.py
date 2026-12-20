from master import _instant as _position


def _seek(track, pad):
    return max(0, _position(track, "music") - 1000 * pad)


def sector_address(track, pad):
    """Closest sector for the drive's absolute seek command."""
    return (_seek(track, pad) * 75 + 500) // 1000


def elapsed(track, pad):
    seconds = _seek(track, pad) // 1000
    return f"{seconds // 60}:{seconds % 60:02}"


def buffer_seconds(track):
    """Reserve enough whole seconds to play through the last sector."""
    return (_position(track, "out") + 999) // 1000
