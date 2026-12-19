from itertools import groupby
from operator import itemgetter

from runs import STANDING_LOADS, dock_for
from staging import load_sequence as plan


def _paperwork_tags(crates):
    for stop, group in groupby(plan(crates), key=itemgetter("stop")):
        yield stop, next(group)["tag"]


def print_queue(run):
    dock = dock_for(run)
    return [
        f"{dock} / stop {stop} / papers in {tag}"
        for stop, tag in _paperwork_tags(STANDING_LOADS[run])
    ]
