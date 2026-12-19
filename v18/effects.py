"""Separate measured behavior from an evidence-backed decision for each change."""
from copy import deepcopy

if __package__:
    from .discover import Tree, digest, dump, require
    from .investigate import classify, observe, validate_evidence, validate_probes
    from .runner import _normalize, _encode
else:
    from discover import Tree, digest, dump, require
    from investigate import classify, observe, validate_evidence, validate_probes
    from runner import _normalize, _encode

VERDICTS = ("intended", "regression", "unresolved")
CHANGES = ("changed", "changed_from_exception")


def _fields(obj, keys):
    require(type(obj) is dict and obj.keys() == set(keys), f"Expected fields {', '.join(keys)}")


def _fresh(review):
    require(review.pin == digest(["v0.18", review.intent, review.identity]), "Review changed")
    for side, tree in review.trees.items():
        require(Tree(tree.root).pin == review.identity[side], "Source changed since review")


def _packet(review, status, rows, probes):
    data = dict(version="0.20", pin=review.pin, intent=review.intent, status=status,
                request_hash=digest(probes), rows=rows, releaseAuthorized=False,
                required=[r["probe"] for r in rows if r["comparison"] in CHANGES])
    return dict(data, measurement=digest(data))


def measure(review, request, *, trusted=False):
    """Validate a pinned probe list. Only trusted=True runs the supplied code."""
    _fields(request, ("pin", "probes"))
    require(type(trusted) is bool, "Expected an explicit boolean trust choice")
    require(review.pin == request["pin"], "Stale request")
    validate_probes(request["probes"])
    probes = deepcopy(request["probes"])
    _fresh(review)
    if not trusted:
        return _packet(review, "not_executed", [], probes)
    rows = []
    for number, call in enumerate(probes, 1):
        old, new = (observe(review.trees[side].root, call) for side in ("before", "after"))
        rows.append(dict(probe=number, call=call, before=old, after=new, comparison=classify(old, new)))
    _fresh(review)
    return _packet(review, "measured", rows, probes)


def _observation(value):
    require(type(value) is dict, "Invalid observation")
    kind = value.get("kind")
    field = {"return": "value", "raise": "type", "unknown": "reason"}.get(
        kind if type(kind) is str else None)
    require(field is not None, "Unknown observation kind")
    _fields(value, ("kind", field))
    if kind == "return":
        _normalize(value[field])
    else:
        require(type(value[field]) is str and value[field].strip(), "Missing observation detail")
    _encode(value)


def _verify(review, packet):
    require(type(packet) is dict and packet.get("status") == "measured", "Need executed measurements")
    rows = packet.get("rows")
    require(type(rows) is list and 1 <= len(rows) <= 6, "Invalid observation count")
    for i, row in enumerate(rows, 1):
        _fields(row, ("probe", "call", "comparison", "before", "after"))
        require(type(row["probe"]) is int and row["probe"] == i, "Incorrect probe order")
        for side in ("before", "after"):
            _observation(row[side])
        require(row["comparison"] == classify(row["before"], row["after"]), "Comparison mismatch")
    probes = [row["call"] for row in rows]
    validate_probes(probes)
    require(dump(packet) == dump(_packet(review, "measured", rows, probes)), "Stale measurement")


def _decisions(packet, response):
    """Check completeness independently of source access, including for offline audits."""
    _fields(response, ("measurement", "decisions"))
    require(response["measurement"] == packet["measurement"], "Verdicts refer to another measurement")
    items = response["decisions"]
    required = set(packet["required"])
    require(type(items) is list and len(items) == len(required), "Decide every changed probe exactly once")
    result = {}
    for decision in items:
        _fields(decision, ("probe", "verdict", "reason", "evidence"))
        number = decision["probe"]
        require(type(number) is int and number in required and number not in result,
                "Unexpected or duplicate probe number")
        require(decision["verdict"] in VERDICTS, "Invalid verdict")
        reason = decision["reason"]
        require(type(reason) is str and reason.strip() and len(reason) <= 1500, "Give a short reason")
        result[number] = decision
    return result


def assess(review, packet, response):
    """Join decisions to host measurements. No calls into the reviewed project."""
    _fresh(review)
    _verify(review, packet)
    decisions = _decisions(packet, response)
    rows = []
    counts = dict.fromkeys((*VERDICTS, "same", "unknown"), 0)
    for source in packet["rows"]:
        row = deepcopy(source)
        decision = decisions.get(row["probe"])
        if decision is None:
            row.update(verdict=row["comparison"], evidence=[], reason=None)
        else:
            citations = validate_evidence(review, decision["evidence"], maximum=6)
            row.update(verdict=decision["verdict"], reason=decision["reason"], evidence=citations)
        counts[row["verdict"]] += 1
        rows.append(row)
    return dict(version="0.20", pin=review.pin, intent=review.intent, measurement=packet["measurement"],
                rows=rows, counts=counts, mixed=bool(counts["regression"] and counts["intended"]),
                needs_review=bool(counts["regression"] or counts["unresolved"] or counts["unknown"]),
                releaseAuthorized=False)
