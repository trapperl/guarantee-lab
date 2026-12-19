"""Decode pressure logger readings into tenths of a kilopascal."""


def parse_sample(field):
    """Decode the sample field of a P3 frame."""
    if len(field) != 4 or not field.isascii() or not field.isdecimal():
        raise ValueError("bad P3 sample")
    return int(field)


def format_kpa(tenths):
    whole, fraction = divmod(tenths, 10)
    return f"{whole}.{fraction} kPa"
