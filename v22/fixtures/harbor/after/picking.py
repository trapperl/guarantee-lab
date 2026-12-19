from tabular import fields

MORNING_RUN = (
    "chalk\t\t12",
    "tape\tD3\t4",
)


def pick_list(home_bins):
    picks = []
    for row in MORNING_RUN:
        item, override, units = fields(row)
        picks.append((override or home_bins[item], item, int(units)))
    return picks
