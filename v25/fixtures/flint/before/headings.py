import filing as sorters


def _join(article, body):
    if not article:
        return body
    if article.upper() == "L":
        return "L’" + body
    return article.capitalize() + " " + body


def _key(article, body, lang):
    return sorters.entry_key(_join(article, body), lang)


def _drawer(card):
    body, _, article = card.partition(", ")
    return _key(article, body, "fr")


def _stock(prefix, words):
    return _key(prefix, " ".join(words), "it")


def _exchange(record):
    number, body = record
    tags = ["", "El", "La", "Els", "Les", "L"]
    return _key(tags[number], body, "ca")
