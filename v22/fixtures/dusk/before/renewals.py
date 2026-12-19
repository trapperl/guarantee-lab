from datetime import date


def reminder_due(expires, run_date):
    """Decide whether an active permit needs a renewal notice."""
    days_left = (date.fromisoformat(expires) - date.fromisoformat(run_date)).days
    return days_left >= 0
