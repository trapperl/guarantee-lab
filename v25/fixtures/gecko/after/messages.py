"""Passenger pickup information for departure boards and dispatch radio."""

import arrival as _arrival


def _screen(line, direction, run):
    district = _arrival._district(line, direction, run)
    return f"{line} to {district.title()}"


def _radio(line, direction, run):
    stop = _arrival._exit(line, direction, run)
    if stop == "quay-south":
        return "Meet at the south pier"
    return "Meet at the rank"


_FORMATS = {"screen": _screen, "radio": _radio}


def pickup_message(line, direction, run, channel):
    render = _FORMATS[channel]
    return render(line, direction, run)


def board_group(line, direction, run):
    station = _arrival._district(line, direction, run)
    return f"{station.upper()}/{direction[0]}"
