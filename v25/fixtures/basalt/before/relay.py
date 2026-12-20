from acquisition import _net


def _leg_time(marks, leg, hold):
    if leg < 1 or leg >= len(marks):
        raise ValueError("incomplete leg")
    return _net(marks, leg, hold)


def split_rank(marks, leg, hold, rivals):
    credited = _leg_time(marks, leg, hold)
    return 1 + sum(other < credited for other in rivals)


def training_goal(marks, leg, hold):
    """A fresh leg has a 20-second goal. Later legs get two extra seconds."""
    limit = 2000 if leg == 1 else 2200
    return _leg_time(marks, leg, hold) < limit
