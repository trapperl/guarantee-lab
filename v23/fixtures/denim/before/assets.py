from slugs import slugify as _slug


def _png_name(title):
    if title.lower().endswith(".png"):
        return title
    return _slug(title) + ".png"


def file_name(title):
    """Choose the filename for a PNG export."""
    return _png_name(title)
