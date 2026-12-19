"""Stations are sandbar, headland and pier. All input angles are whole degrees 0–359."""

from bearings import _sector, _station_sector

_POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]


def chart_label(true_bearing):
    """Label a bearing read directly from the chart."""
    return _POINTS[_sector(true_bearing, 0)]


def wind_group(station, magnetic):
    """Group neighboring magnetic wind directions in pairs after correction."""
    point = _station_sector(station, magnetic)
    return ["N/NE", "E/SE", "S/SW", "W/NW"][point // 2]


def drift_arrow(station, observation):
    """Point downwind given integer knots (zero or more) and magnetic 'from'."""
    if observation["knots"] == 0:
        return "calm"
    point = _station_sector(station, observation["from"])
    return _POINTS[(point + 4) % 8]
