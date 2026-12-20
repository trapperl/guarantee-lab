import headings


def _tokens(record):
    return headings._exchange(record).split()


def already_filed(record, cache):
    """Should the donor skip this title?"""
    key = headings._exchange(record)
    return key in cache


def subheading_match(record, topic):
    """Search the words following the main heading."""
    return topic in _tokens(record)[1:]
