"""Bicycle supplements at the harbour ferry ticket office."""


def cycle_supplement(cycle):
    """Return the supplement in pounds for one crossing."""
    return {"none": 0, "standard": 2, "tandem": 4}[cycle]


def cycle_group(cycles):
    """Total the supplements for a cycling party on one sailing."""
    return sum(cycle_supplement(cycle) for cycle in cycles)
