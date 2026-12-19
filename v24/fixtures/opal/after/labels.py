"""Each parcel has a space-separated UK postcode and a local HH:MM pickup time."""

from dispatch import _collection as _bay_for


def hub_name(parcel):
    """Identify the receiving hub for the linehaul manifest."""
    return _bay_for(parcel).split("-")[0]


def cage_label(parcel):
    """Print a bay and postcode on the sorting cage."""
    return _bay_for(parcel) + " / " + parcel["postcode"].upper()
