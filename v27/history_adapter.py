"""Run inside the isolated snapshot to check PrettyTable's Japanese fixture."""
from hashlib import sha256


def table_digest(headers, rows):
    """Compare the full stripped output using the pinned example's UTF-8 digest."""
    from prettytable import PrettyTable

    table = PrettyTable(headers)
    for row in rows:
        table.add_row(row)
    return sha256(table.get_string().strip().encode("utf-8")).hexdigest()
