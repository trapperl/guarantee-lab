"""Post-hoc Django reductions using stdlib operations on one input each."""
import io
import re
import struct
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, localcontext
from zoneinfo import ZoneInfo


def run(packets):
    results = {}

    def record(case, example, old, new, scope):
        results[case] = dict(input=example, before=str(old), after=str(new), scope=scope)

    p = packets["P02"]
    assert "value.lower()).strip()" in p["before"] and ".strip('-_')" in p["after"]
    slug = "__strip__underscore-value___"
    old = re.sub(r"[-\s]+", "-", slug.strip())
    new = re.sub(r"[-\s]+", "-", slug).strip("-_")
    assert old == slug and new == "strip__underscore-value"
    record("P02", slug, old, new, "Final trimming on already normalized ASCII.")

    p = packets["P05"]
    assert "return days + sign" in p["before"] and "days *= sign" not in p["before"]
    assert "if match.re == iso8601_duration_re:" in p["after"] and "days *= sign" in p["after"]
    days, time, sign = timedelta(days=4), timedelta(hours=1), -1
    old = days + sign * time
    new = days * sign + sign * time
    assert old == timedelta(hours=95) and new == timedelta(hours=-97)
    hour = timedelta(hours=1)
    record("P05", "-P4DT1H", f"{old // hour:+} hours", f"{new // hour:+} hours",
           "Sign handling after the ISO components have been parsed.")

    p = packets["P06"]
    assert "timezone.tzname(None)" in p["before"] and "return str(timezone)" in p["after"]
    # A minimal TZif v1 fixture avoids a dependency on the system timezone database.
    header = b"TZif" + bytes(16) + struct.pack(">6I", 0, 0, 0, 0, 1, 4)
    data = header + struct.pack(">iBB", 10 * 3600, 0, 0) + b"+10\0"
    zone = ZoneInfo.from_file(io.BytesIO(data), key="Etc/GMT-10")
    old, new = zone.tzname(None), str(zone)
    assert old == "+10" and new == "Etc/GMT-10"
    record("P06", "Etc/GMT-10", old, new, "Name extraction on a synthetic fixed-offset ZoneInfo. No SQL.")

    p = packets["P09"]
    assert "delta = now - d" in p["before"] and "now - pivot" in p["after"]
    assert "pivot = datetime.datetime(" in p["after"] and "tzinfo" not in p["after"]
    d, now = datetime(2022, 1, 1, tzinfo=timezone.utc), datetime(2022, 3, 1, tzinfo=timezone.utc)
    delta = now - d
    assert delta.days == 59
    pivot = datetime(d.year, d.month + 2, d.day, d.hour, d.minute, d.second)
    try:
        (now - pivot).total_seconds()
    except TypeError as error:
        new = type(error).__name__
    else:
        raise AssertionError("Expected subtraction to reject the naive pivot")
    record("P09", "2022-01-01 to 2022-03-01 UTC", delta, new,
           "Interval arithmetic for a two-month span, before localized formatting.")

    p = packets["P12"]
    assert "input_val = force_text(text)" in p["before"] and "input_val = repr(text)" in p["after"]
    assert "Decimal(force_text(float(text)))" in p["after"]
    text = Decimal("123456.123456789012345678901")
    with localcontext() as ctx:
        ctx.traps[InvalidOperation] = True
        old = Decimal(str(text))
        try:
            new = Decimal(repr(text))
        except InvalidOperation:
            new = Decimal(str(float(text)))
    assert old == text and new == Decimal("123456.123456789")
    record("P12", repr(text), format(old, ".21f"), format(new, ".21f"),
           "Decimal conversion with str for force_text and Python formatting at 21 places.")
    return results


def alternate_inputs():
    """Run the precision-sensitive inputs proposed by A, B and C."""
    rows = {}
    for role, value in zip("ABC", ("9007199254740993", "9007199254740993.25",
                                   Decimal("9007199254740993.25"))):
        with localcontext() as ctx:
            ctx.traps[InvalidOperation] = True
            before = Decimal(str(value))
            try:
                after = Decimal(repr(value))
            except InvalidOperation:
                after = Decimal(str(float(value)))
        assert before != after
        rows[role] = dict(input=repr(value), before=format(before, ".2f"), after=format(after, ".2f"))
    return rows
