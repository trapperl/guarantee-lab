from master import _instant as _marker


def _frame(reel, cut, last):
    track = cut + 3 if reel == "B" else cut
    if last:
        return (_marker(track, "out") - 1) // 40
    return _marker(track, "music") // 40


def _tile(reel, cut, last):
    # A contact sheet samples the 25 fps preview at five frames per second.
    return _frame(reel, cut, last) // 5


def sheet_number(reel, cut, last):
    return 1 + _tile(reel, cut, last) // 60


def coordinates(reel, cut, last):
    row, column = divmod(_tile(reel, cut, last) % 60, 10)
    return [160 * column, 90 * row]
