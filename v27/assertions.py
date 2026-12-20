"""Plain regression assertions on normalized observations, independent of scoring."""
import json


def _canonical(record):
    if type(record) is not dict or type(record.get("kind")) is not str:
        raise ValueError
    if record["kind"] == "raise" and record.keys() == {"kind", "type"}:
        if type(record["type"]) is not str or not record["type"].isidentifier():
            raise ValueError
    elif record["kind"] == "return" and record.keys() == {"kind", "value"}:
        # Match the plain worker's bounds. Reject implicit JSON conversions
        # such as tuples to lists or numeric keys to strings.
        pending = [(record["value"], 0)]
        for value, depth in pending:
            if depth > 12:
                raise ValueError
            if type(value) is dict:
                if len(pending) + 2 * len(value) > 1024 or any(type(key) is not str for key in value):
                    raise ValueError
                pending.extend((item, depth + 1) for pair in value.items() for item in pair)
            elif type(value) is list:
                if len(pending) + len(value) > 1024:
                    raise ValueError
                pending.extend((item, depth + 1) for item in value)
            elif type(value) is int and value.bit_length() <= 256:
                continue
            elif value is not None and type(value) not in (bool, float, str):
                raise ValueError
    else:
        raise ValueError
    data = json.dumps(record, allow_nan=False, sort_keys=True, ensure_ascii=False,
                      separators=(",", ":")).encode("utf-8")
    if len(data) > 32768:
        raise ValueError
    return data


def evaluate(expected, actual):
    """Compare exact return values or exception types. Unknowns never pass."""
    try:
        return "pass" if _canonical(expected) == _canonical(actual) else "fail"
    except (TypeError, ValueError):
        return "unknown"


def check(folder, call, expected):
    """Run one fresh plain worker, without observing or reusing a Lab result."""
    from v26 import isolate

    actual = isolate.run(folder, call)
    return actual, evaluate(expected, actual)
