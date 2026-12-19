import re

from periods import period_start


def filing_folder(row):
    key = row["period"]
    if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", key):
        return None
    return "payroll/" + period_start(key)
