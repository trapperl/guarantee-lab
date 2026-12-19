def queue(nominations):
    """Rank the requests for the next show."""
    best = {}
    for track, votes in nominations:
        if track not in best or votes > best[track]:
            best[track] = votes
    ranked = sorted(((votes, track) for track, votes in best.items()), reverse=True)
    return [track for votes, track in ranked]
