def group_events(events, idle=15):
    """Keep successive camera events together while the camera is active."""
    groups = []
    active_until = None
    for second in events:
        if second is None:
            active_until = None
            continue
        if active_until is not None and second < active_until:
            groups[-1].append(second)
        else:
            groups.append([second])
        active_until = second + idle
    return groups
