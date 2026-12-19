def reserve(remaining, requested):
    if requested <= remaining:
        return requested
    return 0
