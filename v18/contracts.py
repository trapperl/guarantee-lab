"""Keep a change's purpose, written requirements and caller impact independent."""
from copy import deepcopy

if __package__:
    from .discover import digest, require
    from .effects import _fields, _fresh, _verify
else:
    from discover import digest, require
    from effects import _fields, _fresh, _verify


LABELS = {
    "documentation": ("prior", "current", "conflict", "silent"),
    "goal": ("aligned", "contrary", "unclear"),
    "compatibility": ("break", "no_break", "unclear"),
}


def _references(refs, axis, label):
    require(type(refs) is list and 1 <= len(refs) <= 6, "Give one to six citations per axis")
    seen = set()
    for ref in refs:
        _fields(ref, ("side", "path", "start", "end"))
        a, b = ref["start"], ref["end"]
        require(ref["side"] in ("before", "after") and type(ref["path"]) is str and ref["path"]
                and type(a) is type(b) is int and 1 <= a <= b < a + 80, "Invalid citation")
        key = (ref["side"], ref["path"], a, b)
        require(key not in seen, "Duplicate citation within an axis")
        seen.add(key)
    if axis == "compatibility":
        require(any(r["side"] == "before" for r in refs), "Cite the prior source for compatibility")
    if label == "conflict":
        require(len(refs) >= 2, "Cite both sides of the documentation conflict")


def _decisions(packet, response):
    """Check response structure without accessing the source. Used by the offline audit."""
    _fields(response, ("measurement", "decisions"))
    require(response["measurement"] == packet["measurement"], "Decisions refer to another measurement")
    items = response["decisions"]
    required = set(packet["required"])
    require(type(items) is list and len(items) == len(required), "Decide every changed call once")
    decisions = {}
    for item in items:
        _fields(item, ("probe", *LABELS))
        i = item["probe"]
        require(type(i) is int and i in required and i not in decisions, "Unexpected or duplicate probe")
        for axis, labels in LABELS.items():
            view = item[axis]
            _fields(view, ("label", "reason", "evidence"))
            require(view["label"] in labels, f"Unknown {axis} label")
            reason = view["reason"]
            require(type(reason) is str and reason.strip() and len(reason) <= 1500,
                    f"Give a short {axis} reason")
            _references(view["evidence"], axis, view["label"])
        decisions[i] = item
    return decisions


def _flags(decision):
    goal = decision["goal"]["label"]
    impact = decision["compatibility"]["label"]
    docs = decision["documentation"]["label"]
    return dict(tension=goal == "aligned" and impact == "break",
                needs_review=goal != "aligned" or impact != "no_break" or docs in ("prior", "conflict"))


def _cite(review, ref):
    evidence = review.excerpt(**ref)
    lines = evidence.pop("lines")
    require(any(s.strip() for s in lines), "Empty citation")
    return dict(evidence, excerpt_hash=digest(lines))


def assess_contracts(review, packet, response):
    """Validate a three-part, source-cited response. Never run the project or approve release."""
    _fresh(review)
    _verify(review, packet)
    decisions = _decisions(packet, response)
    rows = []
    for observed in packet["rows"]:
        i = observed["probe"]
        row = deepcopy(observed)
        if i in decisions:
            decision = decisions[i]
            require(any(r["path"] in review.paths for r in decision["goal"]["evidence"]),
                    "Cite a changed file for the goal")
            for axis in LABELS:
                view = decision[axis]
                row[axis] = dict(view, evidence=[_cite(review, ref) for ref in view["evidence"]])
            row.update(_flags(decision))
        else:
            row.update(dict.fromkeys(LABELS))
            row.update(tension=False, needs_review=observed["comparison"] == "unknown")
        rows.append(row)
    return dict(version="0.22", pin=review.pin, intent=review.intent,
                measurement=packet["measurement"], rows=rows,
                tensions=[r["probe"] for r in rows if r["tension"]],
                needs_review=any(r["needs_review"] for r in rows), releaseAuthorized=False)
