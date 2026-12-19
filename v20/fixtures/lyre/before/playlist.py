def queue(nominations):
    """Rank the requests for the next show."""
    ranked = sorted(nominations, key=lambda row: row[1], reverse=True)
    return [track for track, votes in ranked]
