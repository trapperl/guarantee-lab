"""Weekly produce subscriptions."""

from van import route_fee as delivery_cost


def _handling(crates, method):
    if method == "collect":
        return 100
    if method == "van":
        return delivery_cost(crates)
    raise ValueError("unknown fulfilment method")


def order_summary(crates, method):
    """Itemize a subscription in cents, e.g. order_summary(3, "collect")."""
    if crates < 1:
        raise ValueError("choose at least one crate")
    produce = crates * 1800
    fee = _handling(crates, method)
    return {"produce": produce, "handling": fee, "total": produce + fee}


def renewal_price(crates):
    """Quote a doorstep renewal for a member with a reusable crate credit."""
    return order_summary(crates, "van")["total"] - 50
