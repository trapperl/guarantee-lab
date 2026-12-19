"""Read the palette field of a badge template."""

def parse_palette(spec):
    """Build a color lookup from semicolon-separated name=value entries."""
    colors = {}
    for entry in spec.split(";"):
        if not entry.strip():
            continue
        name, value = entry.split("=", 1)
        colors.setdefault(name.strip(), value.strip())
    return colors
