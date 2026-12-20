def short_name(given, family):
    """Set forenames as initials, then a space and the complete surname."""
    initials = [word[0] + "." for word in given.split()]
    return " ".join([*initials, family])
