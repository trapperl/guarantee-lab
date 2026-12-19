"""Plan downstream checks and compare traced calls with plain measurements."""
from copy import deepcopy

if __package__:
    from .callers import callers
    from .callgraph import trace_callers
    from .discover import digest, dump, require
    from .effects import _fields, _fresh, _verify, measure
    from .investigate import validate_probes
    from .runner import _request, run_traced
else:
    from callers import callers
    from callgraph import trace_callers
    from discover import digest, dump, require
    from effects import _fields, _fresh, _verify, measure
    from investigate import validate_probes
    from runner import _request, run_traced


def _target(review, packet, probe):
    _fresh(review)
    _verify(review, packet)
    require(type(probe) is int and probe in packet["required"], "Select a changed probe")
    return packet["rows"][probe-1]["call"]


def _examples(review, paths):
    """Try a few literal uses of each candidate entry. Name matches are hints."""
    entries, seen = set(), set()
    for path in paths:
        entry = path["entry"]
        key = dump(entry)
        if key in entries or len(entry["function"]) > 128:
            continue
        entries.add(key)
        if len(entries) > 8:
            break
        count = 0
        for hit in callers(review, entry["function"], limit=16)["hits"]:
            if "args" not in hit:
                continue
            call = dict(entry, args=hit["args"], kwargs=hit["kwargs"])
            try:
                _request(call)
            except ValueError:
                continue
            if dump(call) in seen:
                continue
            seen.add(dump(call))
            source = {k:hit[k] for k in ("side", "path", "start", "end")}
            yield dict(id=len(seen), call=call, source=source, match="name-only")
            count += 1
            if count == 3:
                break


def plan_impact(review, packet, probe=1, *, depth=3, limit=20):
    """Return static paths and examples for a measured change. Never import the project."""
    target = _target(review, packet, probe)
    plan = trace_callers(review, deepcopy(target), depth=depth, limit=limit)
    return dict(plan, measurement=packet["measurement"], probe=probe,
                examples=list(_examples(review, plan["paths"])))


def impact_request(review, packet, probe, probes):
    """Bind one to six host-selected downstream inputs to an existing measurement."""
    target = _target(review, packet, probe)
    validate_probes(probes)
    for call in probes:
        require(call["import_root"] == target["import_root"], "Use a common import root")
        require((call["module"], call["function"]) != (target["module"], target["function"]),
                "Select a different downstream function")
    return dict(pin=review.pin, measurement=packet["measurement"], probe=probe, probes=deepcopy(probes))


def _unknown():
    return dict(status="unknown", hits=0, matched=0, frames=[])


def _trace(root, call, target, expected):
    """Disagreeing traces or changes caused by instrumentation give no evidence."""
    if expected["kind"] == "unknown":
        return _unknown()
    first, second = (run_traced(root, call, target) for _ in range(2))
    if dump(first) != dump(second) or dump(first["observation"]) != dump(expected):
        return _unknown()
    return first["trace"]


def _relation(comparison, old, new):
    """Name the observation, without assigning causality or judging compatibility."""
    a, b = old["status"], new["status"]
    if comparison == "unknown" or "unknown" in (a, b):
        return "unknown"
    def route(trace):
        return [(f["path"], f["function"]) for f in trace["frames"]]

    if a != b or route(old) != route(new):
        return "route_changed"
    if a == "matched":
        return "matched_same" if comparison == "same" else "matched_changed"
    return a


def impact(review, packet, request, *, trusted=False):
    """Replay callers with and without tracing. The downstream packet works with assess_contracts."""
    require(type(trusted) is bool, "Expected an explicit boolean trust choice")
    _fields(request, ("pin", "measurement", "probe", "probes"))
    probe = request["probe"]
    checked = impact_request(review, packet, probe, request["probes"])
    require(dump(checked) == dump(request), "Stale impact request")
    target = packet["rows"][probe-1]["call"]
    plain = measure(review, dict(pin=review.pin, probes=checked["probes"]), trusted=trusted)
    rows = []
    for row in plain["rows"]:
        before, after = (_trace(review.trees[side].root, row["call"], target, row[side])
                         for side in ("before", "after"))
        relation = _relation(row["comparison"], before, after)
        rows.append(dict(probe=row["probe"], relation=relation, before=before, after=after))
    _fresh(review)
    report = dict(version="0.23", pin=review.pin, measurement=packet["measurement"],
                  probe=probe, target=deepcopy(target), status=plain["status"],
                  downstream=plain, rows=rows, releaseAuthorized=False)
    return dict(report, fingerprint=digest(report))
