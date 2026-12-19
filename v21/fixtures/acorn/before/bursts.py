def group_events(events, idle=15):
    """Keep successive camera events together while the camera is active."""
    groups = []
    for second in events:
        if not groups or second - groups[-1][-1] > idle:
            groups.append([])
        groups[-1].append(second)
    return groups
