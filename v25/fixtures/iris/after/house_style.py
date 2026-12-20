def short_name(given, family):
    """Set forenames as initials, then a space and the complete surname."""
    initials = ["-".join(part[0] + "." for part in word.split("-")) for word in given.split()]
    return " ".join([*initials, family])
