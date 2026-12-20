"""Work orders for the terminal crews."""

from invoices import _powered_days as _days
from movements import _yard as _storage


def generator_shifts(berth, day, window, prefiled):
    """Provide two technicians per day on the temporary power supply."""
    return 2 * _days(berth, day, window, prefiled)


def _reefer(berth, day, window, prefiled):
    duration = _storage(True, berth, day, window, prefiled)
    if duration < 10:
        return "plug"
    return "service"


def reefer_work(berth, day, window, prefiled):
    if window == "dawn":
        return "handover"
    job = _reefer(berth, day, window, prefiled)
    return f"{berth}/{job}"


def move_order(berth, day, window, prefiled):
    """Keep dry cargo near its unloading ramp for at most 17 blocks."""
    blocks = _storage(False, berth, day, window, prefiled)
    if blocks <= 17:
        return berth
    return "annex" if prefiled else "holding"
