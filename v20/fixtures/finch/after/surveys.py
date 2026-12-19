def select_minutes(minutes, start, stop):
    if start < stop:
        return [minute for minute in minutes if start <= minute < stop]
    return [minute for minute in minutes if minute >= start or minute < stop]
