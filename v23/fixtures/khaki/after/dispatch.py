"""Domestic letter service for the print shop."""

from packing import envelope_grams


def _packed_weight(contents, envelope):
    if contents < 0:
        raise ValueError("Contents cannot have negative weight")
    return contents + envelope_grams(envelope)


def postage_cents(contents, envelope="paper"):
    """Price a letter by each started 100 grams, including the envelope.

    For a small booklet use postage_cents(187, envelope="padded").
    """
    grams = _packed_weight(contents, envelope)
    blocks = (grams + 99) // 100
    return 95 + 35 * (blocks - 1)


def fits_letter_limit(contents, envelope="paper"):
    """Check the carrier's weight limit for the letter service."""
    return _packed_weight(contents, envelope) <= 500
