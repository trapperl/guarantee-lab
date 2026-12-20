"""Final blank sizes for workshop tickets."""


def dimensions(width, height, allowances):
    across, down = allowances
    return [width + across, height + down]
