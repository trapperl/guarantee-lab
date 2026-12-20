"""Integer points awarded on hotel spend."""


def stay_points(rate_cents, nights, promotional):
    """Award one base point for each whole unit of currency."""
    units = rate_cents * nights // 100
    return units * 2 if promotional else units
