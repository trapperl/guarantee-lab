from exchange import _tokens as _parts


def _entry(record):
    words = _parts(record)
    return {"heading": words[0], "continuation": " ".join(words[1:])}


def index_mark(record):
    """Reserve the first three columns for the heading."""
    return _entry(record)["heading"][:3].upper()


def continuation_text(record):
    return _entry(record)["continuation"]
