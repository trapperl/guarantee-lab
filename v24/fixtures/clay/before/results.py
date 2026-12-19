from championship import finish_points as _award


def _team_results(team, order):
    points = []
    for place, entrant in enumerate(order, start=1):
        if entrant == team:
            points.append(_award(place))
    return points
