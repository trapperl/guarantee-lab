from datetime import date

import pickups as van
from crews import active_crews


def weekly_bulletin(year, week):
    monday = date.fromisocalendar(year, week, 1)
    visit = van.pickup_date(monday.isoformat())
    return {
        "collection": visit,
        "route": van.route_number(visit),
        "crews": active_crews(week),
    }
