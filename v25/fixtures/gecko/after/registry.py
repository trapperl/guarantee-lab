"""Translate the timetable's platform codes to names in the station directory."""


def station_id(platform):
    """Drop the numeric platform suffix."""
    return platform.rsplit("-", 1)[0]
