import contributors as _people


# Each row holds opening folio, writer and optional translator.
_FEATURES = {
    "winter": [[1, "eb", None], [8, "gw", "sa"], [17, "eb", None]],
    "spring": [[1, "gw", None], [6, "an", None], [20, "eb", "js"]],
    "summer": [[1, "eb", "sa"], [11, "gw", None], [16, "an", None]],
}


def _slot(issue, page):
    rows = _FEATURES[issue]
    for index in (2, 1, 0):
        if page >= rows[index][0]:
            return index


def _byline(issue, slot, translated):
    record = _FEATURES[issue][slot]
    contributor = record[2 if translated else 1]
    if contributor is None:
        return ""
    return _people._display(contributor)


def _writer(issue, page):
    return _byline(issue, _slot(issue, page), False)
