from swatches import parse_palette

THEMES = {
    "guest": "ink=midnightblue;paper=ivory",
    "host": "paper=darkgreen;ink=white",
}


def badge_style(role):
    palette = parse_palette(THEMES[role])
    return {"color": palette["ink"], "background": palette["paper"]}
