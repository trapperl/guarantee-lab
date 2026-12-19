def peak_index(counts):
    """Locate the strongest channel in a nonempty list of nonnegative integers."""
    start = counts.index(max(counts))
    end = start
    while end + 1 < len(counts) and counts[end + 1] == counts[start]:
        end += 1
    # Use the upper middle channel for an even width.
    return (start + end + 1) // 2
