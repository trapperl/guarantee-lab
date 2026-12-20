"""Make an alphabetical filing title for a single catalogue entry."""


def entry_key(title, language):
    articles = {
        "fr": ("le", "la", "les"),
        "it": ("il", "lo", "la", "i", "gli", "le"),
        "ca": ("el", "la", "els", "les"),
    }
    text = title.lower()
    head, space, rest = text.partition(" ")
    if space and head in articles[language]:
        text = rest
    elif text.startswith(("l'", "l’")):
        text = text[2:]
    return text.replace("'", "").replace("’", "")
