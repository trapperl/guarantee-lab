def channel_count(model, mode="basic"):
    """DMX channels occupied by one lamp in the selected control mode."""
    profiles = {
        "wash": {"basic": 4, "extended": 8},
        "spot": {"basic": 6, "extended": 14},
        "bar": {"basic": 8, "extended": 24},
    }
    return profiles[model][mode]
