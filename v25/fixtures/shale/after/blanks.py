"""Final blank sizes for workshop tickets."""


def dimensions(width, height, allowances):
    across, down = allowances
    return sorted([width + across, height + down], reverse=True)
