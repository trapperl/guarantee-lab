import peaks as _peaks


def _channels(scan):
    totals = scan["totals"]
    return [end - start for start, end in zip(totals, totals[1:])]


def _strongest(counts):
    channel = _peaks.peak_index(counts)
    return {"channel": channel, "height": counts[channel]}


def _line(scan):
    counts = _channels(scan)
    if scan["sweep"] == "return":
        counts.reverse()
    return _strongest(counts)
