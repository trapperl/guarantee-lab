"""Resolve the exit for a scheduled arrival."""

from registry import station_id as _lookup
import timetable as _times


def _exit(line, direction, run):
    platform = _times._platform(line, direction, run)
    return _lookup(platform)


def _district(line, direction, run):
    name = _exit(line, direction, run)
    return name.partition("-")[0]
