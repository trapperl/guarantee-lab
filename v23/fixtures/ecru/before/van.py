"""Charges for local delivery of produce crates."""


def route_fee(crates):
    """Return the van charge in cents for one or more crates."""
    if crates < 1:
        raise ValueError("a delivery needs at least one crate")
    return 425 + 80 * (crates - 1)


def shared_stop(crates, members):
    """Split a stop evenly, rounding each member's share up to a cent."""
    return (route_fee(crates) + members - 1) // members
