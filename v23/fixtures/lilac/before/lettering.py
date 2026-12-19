"""Typography for film titles in the festival programme."""


def film_title(text):
    """Capitalise words in a title supplied by the schedule feed."""
    return " ".join(word.capitalize() for word in text.split())


def index_line(title, year):
    """Format the title and release year for the printed index."""
    return f"{film_title(title)} ({year})"
