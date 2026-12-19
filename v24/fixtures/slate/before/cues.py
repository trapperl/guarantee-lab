"""Supported profiles are film, broadcast and web. All times are whole numbers."""

import timeline as _track


def chapter_boundary(start, length, profile):
    """Return a chapter's exclusive end frame given nonnegative seconds."""
    return _track._frame_span(start * 1000, length * 1000, profile)[1]


def subtitle_range(start_ms, length_ms, profile):
    """Return inclusive frame bounds for a nonnegative start and positive length."""
    first, stop = _track._frame_span(start_ms, length_ms, profile)
    return [first, stop - 1]
