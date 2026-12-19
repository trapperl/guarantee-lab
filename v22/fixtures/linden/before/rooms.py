"""Times are integer minutes from local midnight."""


def can_follow(previous_end, next_start):
    """Check the room reset interval between two sessions."""
    return next_start - previous_end >= 10


def clock_label(minute):
    hours, minutes = divmod(minute, 60)
    return f"{hours:02d}:{minutes:02d}"
