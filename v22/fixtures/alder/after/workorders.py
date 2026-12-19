"""Build the maintenance desk's dispatch list."""


def dispatch_order(requests):
    """List outstanding work order numbers, highest priority first."""
    pending = (row for row in requests if not row.get("closed"))
    queue = sorted(pending, key=lambda row: (-row["priority"], row["room"]))
    return [row["number"] for row in queue]
