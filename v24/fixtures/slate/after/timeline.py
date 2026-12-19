from frameclock import end_frame as _stop


def _frame_span(start_ms, duration_ms, profile):
    rate = {"film": 24, "broadcast": 25, "web": 30}[profile]
    first = start_ms * rate // 1000
    return [first, _stop(start_ms + duration_ms, rate)]
