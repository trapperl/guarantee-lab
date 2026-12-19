import gazetteer as _names


def _stop_name(stop_id, compact):
    code = {11: "CT", 23: "PR", 32: "LK", 47: "MR"}[stop_id]
    if compact:
        return _names.station_name(code, style="compact")
    return _names.station_name(code)


def _terminal(line, direction, compact=False):
    stops = {"N": [11, 23, 47], "S": [32, 47, 11]}[line]
    end = {"out": -1, "in": 0}[direction]
    return _stop_name(stops[end], compact)
