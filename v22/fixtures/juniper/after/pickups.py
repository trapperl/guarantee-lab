from datetime import date, timedelta


def pickup_date(reference):
    """Find the Tuesday pickup for an ISO calendar date."""
    day = date.fromisoformat(reference)
    offset = (1 - day.weekday()) % 7
    return (day + timedelta(days=offset or 7)).isoformat()


def route_number(reference):
    week = date.fromisoformat(reference).isocalendar()[1]
    return 1 if week % 2 else 2
