from contents import _writer as _lead


def _head(issue, page):
    if page % 2 == 0:
        return "IRIS"
    return _lead(issue, page)


def running_head(issue, page, edition):
    text = _head(issue, page)
    width = 9 if edition == "pocket" else 14
    return text if len(text) <= width else text.split()[-1]


def needs_condensing(issue, page):
    """The spine has room for nine characters in the regular face."""
    return len(_head(issue, page)) > 9


def filing_tab(issue, page):
    return _lead(issue, page).split()[-1][0]
