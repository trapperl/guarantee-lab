from bursts import group_events


def _panels(trail):
    # One panel per burst. Each panel includes the closing frame.
    for group in group_events(trail["seconds"], idle=trail["idle_seconds"]):
        yield {"first": group[0], "last": group[-1], "frames": len(group)}
