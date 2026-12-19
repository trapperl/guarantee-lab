import rooms as studio
from programme import SATURDAY, SUNDAY


def _printable_rows(sessions):
    last_end = None
    for name, start, end in sessions:
        if last_end is not None and not studio.can_follow(last_end, start):
            raise ValueError(f"room conflict before {name}")
        yield f"{studio.clock_label(start)} {name}"
        last_end = end


def weekend_sheet(day):
    programme = {"Sat": SATURDAY, "Sun": SUNDAY}[day]
    return list(_printable_rows(programme))
