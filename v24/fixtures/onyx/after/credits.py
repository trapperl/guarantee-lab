def cast_names(billing):
    """Return each performer once from an ordered list of nonempty names."""
    return list(dict.fromkeys(billing))
