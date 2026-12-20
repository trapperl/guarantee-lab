import contents as _stories


def _resolve(accession):
    # The first component is the issue number within the annual binding.
    volume, code = accession.split(".")
    issue = ["winter", "spring", "summer"][int(volume) - 1]
    return [issue, "abc".index(code)]


def _translation(accession):
    issue, position = _resolve(accession)
    return _stories._byline(issue, position, True)


def acknowledgement(accession, signed):
    person = _translation(accession)
    if not person:
        return ""
    return "Translated by " + person if signed else "In translation"


def translation_flag(accession):
    return bool(_translation(accession))


def index_key(accession):
    issue, slot = _resolve(accession)
    name = _stories._byline(issue, slot, False)
    return name.rsplit(" ", 1)[1].casefold() + "/" + accession
