import re


def tokens(text):
    """Extract lowercase words from text containing ASCII letters, spaces and apostrophes."""
    return re.findall(r"[a-z]+(?:['’][a-z]+)*", text.lower())
