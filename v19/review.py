"""Run one assigned investigation using the v0.18 search and execution engine."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from investigate import Review, dump, investigate, read, require, unique


def convert(review, request):
    """Expand compact citation and call tuples into a pinned v0.18 plan."""
    require(set(request) == {"assessment", "claim", "evidence", "probes"}, "Unexpected plan fields")
    return dict(pin=review.pin, assessment=request["assessment"], claim=request["claim"],
                evidence=[dict(side=s, path=p, start=i, end=j) for s,p,i,j in request["evidence"]],
                probes=[dict(import_root=r, module=m, function=f, args=a, kwargs=k)
                        for r,m,f,a,k in request["probes"]])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("action", choices=["brief", "search", "show", "check", "submit"])
    p.add_argument("params", nargs="*")
    p.add_argument("--trust-code", action="store_true")
    a = p.parse_args()
    folder = a.folder
    info = read(folder / "assignment.json")
    rev = Review(folder / "before", folder / "after", info["intent"])
    require(rev.pin == info["pin"], "Assignment changed")
    if a.action == "submit":
        require(not (folder / "plan.json").exists(), "This review is already submitted")
    plan = None
    if a.action == "brief":
        result = rev.brief()
    elif a.action == "search":
        result = rev.search(*a.params)
    elif a.action == "show":
        side,path,start,end = a.params
        result = rev.excerpt(side, path, int(start), int(end))
        result["lines"] = [f"{i} {line}" for i,line in enumerate(result["lines"], int(start))]
    else:
        plan = convert(rev, json.loads(sys.stdin.read(262145), object_pairs_hook=unique))
        report = investigate(rev, plan, trusted=a.trust_code)
        result = {k:report[k] for k in ("status", "observations", "plan_hash")}
    if a.action == "submit":
        require(a.trust_code or not plan["probes"], "Submit only after observing the calls")
        with (folder / "plan.json").open("x", encoding="utf8") as f:
            print(json.dumps(plan, ensure_ascii=False, indent=2), file=f)
    with (folder / "trace.jsonl").open("a", encoding="utf8") as f:
        print(dump(dict(action=a.action, params=a.params, trusted=a.trust_code,
                        plan_hash=result.get("plan_hash"))), file=f)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as exc:
        sys.exit(str(exc)[:400])
