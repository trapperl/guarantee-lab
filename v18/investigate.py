"""Review two Python trees, trace citations and replay declarative probes."""
import argparse
import json
import sys
from pathlib import Path

if __package__:
    from .discover import Review, Tree, digest, dump, require
    from .runner import run_probe, _request
else:  # Keep the standalone v0.18 checkout commands working.
    from discover import Review, Tree, digest, dump, require
    from runner import run_probe, _request


def observe(root, probe):
    first, second = run_probe(root, probe), run_probe(root, probe)
    if dump(first) != dump(second):
        return {"kind": "unknown", "reason": "Two runs differed"}
    return first


def classify(old, new):
    if "unknown" in (old["kind"], new["kind"]):
        return "unknown"
    if dump(old) == dump(new):
        return "same"
    return "changed" if old["kind"] == "return" else "changed_from_exception"


def validate(review, plan):
    require(type(plan) is dict and set(plan) == {"pin", "assessment", "claim", "evidence", "probes"},
            "Expected pin, assessment, claim, evidence and probes")
    require(plan["pin"] == review.pin, "Stale plan or changed intent")
    require(plan["assessment"] in ("concern", "intended", "uncertain"), "Invalid assessment")
    require(type(plan["claim"]) is str and 0 < len(plan["claim"].strip()) <= 1500, "Invalid claim")
    citations = validate_evidence(review, plan["evidence"])
    validate_probes(plan["probes"], allow_empty=plan["assessment"] == "uncertain")
    return citations


def validate_evidence(review, refs, maximum=12):
    require(type(refs) is list and 1 <= len(refs) <= maximum, f"Expected 1 to {maximum} citations")
    citations = []
    for r in refs:
        require(type(r) is dict and set(r) == {"side", "path", "start", "end"}, "Invalid citation")
        src = review.excerpt(**r)
        lines = src.pop("lines")
        require(any(s.strip() for s in lines), "Empty citation")
        citations.append(dict(src, excerpt_hash=digest(lines)))
    require(any(r["path"] in review.paths for r in citations), "Cite a changed file")
    return citations


def validate_probes(probes, *, allow_empty=False):
    require(type(probes) is list and len(probes) <= 6, "At most six probes")
    require(probes or allow_empty, "A claim requires a probe")
    for probe in probes:
        _request(probe)
    require(len({dump(p) for p in probes}) == len(probes), "Duplicate probe")


def investigate(review, plan, *, trusted=False, fix=None):
    citations = validate(review, plan)
    roots = dict(review.trees)
    if fix is not None:
        roots["fix"] = Tree(fix)
    result = dict(version="0.18", pin=review.pin, trees={k:t.pin for k,t in roots.items()},
                  plan_hash=digest(plan), citations=citations, observations=[],
                  assessment=plan["assessment"], claim=plan["claim"], releaseAuthorized=False)
    if not trusted:
        return dict(result, status="not_executed")
    for t in roots.values():
        require(t.pin == Tree(t.root).pin, "Source changed before execution")
    for i, probe in enumerate(plan["probes"], 1):
        values = {k: observe(t.root, probe) for k,t in roots.items()}
        state = classify(values["before"], values["after"])
        row = dict(probe=i, comparison=state, **values)
        if fix is not None:
            row["restored"] = (None if state == "unknown" or values["fix"]["kind"] == "unknown"
                               else state.startswith("changed") and dump(values["before"]) == dump(values["fix"]))
        result["observations"].append(row)
    for t in roots.values():
        require(t.pin == Tree(t.root).pin, "Source changed during execution")
    states = {o["comparison"] for o in result["observations"]}
    if states & {"changed", "changed_from_exception"}:
        status = "difference_observed"
    elif not states or "unknown" in states:
        status = "inconclusive"
    else:
        status = "no_difference_observed"
    return dict(result, status=status)


def unique(pairs):
    d = dict(pairs)
    require(len(d) == len(pairs), "Duplicate JSON key")
    return d


def read(path, *, limit=262144):
    with Path(path).open("rb") as f:
        raw = f.read(limit + 1)
    require(len(raw) <= limit, "Input too large")
    return json.loads(raw, object_pairs_hook=unique)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("before", type=Path)
    p.add_argument("after", type=Path)
    p.add_argument("--intent", required=True)
    sub = p.add_subparsers(dest="action", required=True)
    sub.add_parser("brief")
    sub.add_parser("search").add_argument("term")
    show = sub.add_parser("show")
    show.add_argument("side", choices=["before", "after"])
    show.add_argument("path")
    show.add_argument("start", type=int)
    show.add_argument("end", type=int)
    check = sub.add_parser("check")
    check.add_argument("plan", type=Path)
    check.add_argument("--trust-code", action="store_true", help="Run the supplied functions in trusted checkouts")
    check.add_argument("--fix", type=Path)
    capture = sub.add_parser("measure", help="Validate calls or measure trusted snapshots")
    capture.add_argument("request", type=Path)
    capture.add_argument("--trust-code", action="store_true")
    verdict = sub.add_parser("assess", help="Attach cited verdicts without executing project code")
    verdict.add_argument("measurement", type=Path)
    verdict.add_argument("response", type=Path)
    find = sub.add_parser("contracts", help="Find evidence of requirements and dependencies")
    find.add_argument("measurement", type=Path)
    find.add_argument("--limit", type=int, default=12)
    weigh = sub.add_parser("assess-contracts", help="Validate documentation, goal and compatibility decisions")
    weigh.add_argument("measurement", type=Path)
    weigh.add_argument("response", type=Path)
    trace = sub.add_parser("trace-callers", help="Trace possible callers of a changed input")
    trace.add_argument("measurement", type=Path)
    trace.add_argument("--probe", type=int, default=1)
    trace.add_argument("--depth", type=int, default=3)
    trace.add_argument("--limit", type=int, default=20)
    effects = sub.add_parser("impact", help="Check downstream inputs and trace the selected call")
    effects.add_argument("measurement", type=Path)
    effects.add_argument("request", type=Path)
    effects.add_argument("--trust-code", action="store_true")
    uses = sub.add_parser("callers", help="Find definitions, tests and possible callers")
    uses.add_argument("function")
    uses.add_argument("--limit", type=int, default=20)
    propose = sub.add_parser("suggest", help="Propose tests from source or pinned seeds")
    propose.add_argument("request", nargs="?", type=Path)
    propose.add_argument("--limit", type=int, default=18)
    follow = sub.add_parser("challenge", help="Propose follow-up tests after measurement")
    follow.add_argument("measurement", type=Path)
    follow.add_argument("--hypothesis", required=True)
    follow.add_argument("--limit", type=int, default=18)
    select = sub.add_parser("select", help="Select candidate numbers into a measurement request")
    select.add_argument("proposal", type=Path)
    select.add_argument("ids", nargs="+", type=int)
    a = p.parse_args()
    review = Review(a.before, a.after, a.intent)
    if a.action == "brief":
        result = review.brief()
    elif a.action == "search":
        result = review.search(a.term)
    elif a.action == "show":
        result = review.excerpt(a.side, a.path, a.start, a.end)
    elif a.action in ("suggest", "challenge", "callers", "select"):
        if __package__:
            from .callers import callers
            from .discovery import suggest, challenge, select_probes
        else:
            from callers import callers
            from discovery import suggest, challenge, select_probes
        if a.action == "callers":
            result = callers(review, a.function, limit=a.limit)
        elif a.action == "suggest":
            result = suggest(review, read(a.request, limit=4 * 1024**2) if a.request else None, limit=a.limit)
        elif a.action == "challenge":
            result = challenge(review, read(a.measurement, limit=4 * 1024**2),
                               a.hypothesis, limit=a.limit)
        else:
            result = select_probes(review, read(a.proposal, limit=12 * 1024**2), a.ids)
    elif a.action in ("contracts", "assess-contracts"):
        if __package__:
            from .contracts import assess_contracts
            from .obligations import contracts
        else:
            from contracts import assess_contracts
            from obligations import contracts
        packet = read(a.measurement, limit=4 * 1024**2)
        if a.action == "contracts":
            result = contracts(review, packet, limit=a.limit)
        else:
            result = assess_contracts(review, packet, read(a.response, limit=4 * 1024**2))
    elif a.action in ("trace-callers", "impact"):
        if __package__:
            from .impact import plan_impact, impact
        else:
            from impact import plan_impact, impact
        packet = read(a.measurement, limit=4 * 1024**2)
        if a.action == "trace-callers":
            result = plan_impact(review, packet, a.probe, depth=a.depth, limit=a.limit)
        else:
            result = impact(review, packet, read(a.request, limit=4 * 1024**2), trusted=a.trust_code)
    elif a.action in ("measure", "assess"):
        if __package__:
            from .effects import assess, measure
        else:
            from effects import assess, measure
        if a.action == "measure":
            result = measure(review, read(a.request, limit=4 * 1024**2), trusted=a.trust_code)
        else:
            result = assess(review, read(a.measurement, limit=4 * 1024**2), read(a.response))
    else:
        result = investigate(review, read(a.plan), trusted=a.trust_code, fix=a.fix)
    print(json.dumps(result, ensure_ascii=True, indent=2, allow_nan=False))


def cli():
    try:
        main()
    except (OSError, ValueError, RecursionError) as error:
        print(str(error)[:400], file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    cli()
