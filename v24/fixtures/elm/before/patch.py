"""A rig has one to eight W1, S2 or B4 lamps. Presets are house and tour."""

from console import _widths


def addresses(units, preset):
    """Start channels in cabling order, using a packed universe starting at 1."""
    starts = []
    channel = 1
    for width in _widths(units, preset):
        starts.append(channel)
        channel += width
    return starts


def bank_count(units, preset):
    """Each lamp gets its own full banks of 16 faders on the manual desk."""
    return sum((width + 15) // 16 for width in _widths(units, preset))


def house_capacity(units):
    """Channels left on the venue's 512-channel universe in house mode."""
    return 512 - sum(_widths(units, "house"))
