"""Weights for envelopes kept at the dispatch bench."""


def envelope_grams(style):
    """Return the empty weight of one envelope, including its closure."""
    return {"paper": 12, "padded": 24, "board": 55}[style]


def carton_grams(style, quantity):
    """Estimate the weight of the empty envelopes in a supply carton."""
    return quantity * envelope_grams(style)
