_WIDTH = {"pit": 12, "circle": 10, "loft": 8}


def chair(block, row, offset):
    """Translate the installer strip position to the number on a patron's chair."""
    width = _WIDTH[block]
    reverse = (row - 1) % 3 == 1
    number = width - offset if reverse else offset + 1
    prefix = {"pit": "P", "circle": "C", "loft": "L"}[block]
    return f"{prefix}-{'ABCDEF'[row - 1]}-{number:02}"
