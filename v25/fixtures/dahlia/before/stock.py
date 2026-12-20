from bevel import opening as _window


# Mount and sheet sizes are stored upright.
_SIZES = {
    "card": [200, 250, 105, 148],
    "print": [300, 400, 210, 297],
    "folio": [400, 500, 297, 420],
}


def _mount(kind, wide, surface):
    width, height, x, y = _SIZES[kind]
    if wide:
        width, height, x, y = height, width, y, x
    lip = 3 if surface == "rag" else 2
    return _window(width, height, x, y, lip)


def _edition(sku):
    size, run = sku.split("-")
    kind = {"S": "card", "M": "print", "L": "folio"}[size]
    wide = run[0] == "H"
    finish = "rag" if run[1] == "R" else "satin"
    return _mount(kind, wide, finish)
