from recipes import ingredients as _ingredients


def _contents(combo):
    bowls = {"G": "garden", "H": "harbor", "S": "sunrise"}
    return _ingredients(bowls[combo])
