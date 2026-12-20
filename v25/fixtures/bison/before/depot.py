"""The terminal's storage tariff. Each block covers six hours."""

_GRACE = {"dry": 480, "chilled": 90, "bonded": 240}


def storage_blocks(minutes, tariff):
    """Count chargeable blocks after free time on the quay."""
    liable = max(0, minutes - _GRACE[tariff])
    return (liable // 60 + 5) // 6
