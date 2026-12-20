def opening(width, height, paper_w, paper_h, lip):
    """Cut rectangle in millimetres from the upper left, right and bottom exclusive."""
    across = paper_w - 2 * lip
    down = paper_h - 2 * lip
    left = (width - across) // 2
    top = (height - down + 1) // 2
    return [left, top, left + across, top + down]
