from headings import _stock


def _title(row):
    accession, prefix, words = row
    return _stock(prefix, words)


def _ordered(rows):
    pairs = []
    for row in rows:
        pairs.append([_title(row), row[0]])
    return sorted(pairs)


def run_sheet(rows):
    """Print accession numbers in filing order, using accession to break ties."""
    return [accession for title, accession in _ordered(rows)]


def same_label(prefix, left_words, right_words):
    """Within one prefix tray, check whether two spines need disambiguation."""
    return _stock(prefix, left_words) == _stock(prefix, right_words)
