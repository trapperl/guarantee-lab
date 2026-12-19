import locales


def _file_locale(filename):
    stem, pair, extension = filename.rsplit(".", 2)
    language, region = pair.split("_")
    key = locales.language_tag(language, region).lower()
    return {"title": stem, "locale": key}
