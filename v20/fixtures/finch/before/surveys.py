def select_minutes(minutes, start, stop):
    if stop < start:
        raise ValueError("window ends before it starts")
    return [minute for minute in minutes if start <= minute < stop]
