import acquisition as capture


def _reviewed_time(opening, closing):
    if opening == closing:
        raise ValueError("empty clip")
    return capture._camera(opening, closing)


def breaks_record(opening, closing, record):
    return _reviewed_time(opening, closing) < record


def ticker(opening, closing):
    """Clips on the stadium feed show tenths."""
    tenths = _reviewed_time(opening, closing) // 10
    return f"{tenths // 10}.{tenths % 10}"
