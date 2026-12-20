def milliseconds(sector):
    """Time from disc origin at 75 sectors per second."""
    return (sector * 1000 + 37) // 75
