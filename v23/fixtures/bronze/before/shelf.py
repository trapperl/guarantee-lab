import labels


def bin_card(code, *, bagged):
    """Build the stockroom card for an item."""
    if bagged:
        return labels.bag_tag(code)
    return f"loose-{code.lower()}"
