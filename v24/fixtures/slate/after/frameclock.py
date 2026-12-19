def end_frame(milliseconds, fps):
    """Exclusive end frame for a nonnegative millisecond time and integer fps."""
    return (milliseconds * fps + 999) // 1000
