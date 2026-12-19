from patchlist import fixtures


def _addresses(cue):
    # Each occupied address drives one fixture.
    return dict(enumerate(fixtures(cue["names"]), start=1))
