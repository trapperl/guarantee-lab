from acquisition import _strip as _read


def _gap(leader, rider):
    first = _read(leader)
    return _read(rider) - first


def result_line(leader, rider):
    """Print the time back from the leader, or mark a shared first."""
    behind = _gap(leader, rider)
    if not behind:
        return "joint first"
    return f"+{behind // 100}.{behind % 100:02}"


def archive_minute(rider):
    """Choose the clip folder by the official minute of finish."""
    return _read(rider) // 6000
