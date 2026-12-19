def fixtures(names):
    """Return the first appearance of each fixture."""
    seen = set()
    ordered = []
    for name in names:
        if name not in seen:
            ordered.append(name)
            seen.add(name)
    return ordered
