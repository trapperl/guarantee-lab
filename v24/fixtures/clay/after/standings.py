"""Supply a team name and the list of team names in finish order, one per car."""

from results import _team_results as _finishes


def scoring_cars(team, order):
    """Count all of the team's cars that finished in the points."""
    return sum(points > 0 for points in _finishes(team, order))


def team_score(team, order):
    """Only the first two cars from each team count toward the championship."""
    return sum(_finishes(team, order)[:2])
