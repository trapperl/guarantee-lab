"""Typography for film titles in the festival programme."""


def film_title(text):
    """Capitalise words in a title supplied by the schedule feed."""
    words = ("-".join(part.capitalize() for part in word.split("-")) for word in text.split())
    return " ".join(words)


def index_line(title, year):
    """Format the title and release year for the printed index."""
    return f"{film_title(title)} ({year})"
