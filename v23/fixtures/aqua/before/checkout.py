from rates import local_fee as handling


def _billable_fee(weight_g):
    return max(50, handling(weight_g))


def quote_postage(weight_g):
    """Quote local postage in cents."""
    return _billable_fee(weight_g)
