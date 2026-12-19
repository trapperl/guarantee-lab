"""Give one reviewer read-only access to one measured pair and accept one response."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from contracts import LABELS, assess_contracts
from discover import Review, digest, require
from effects import _verify
from investigate import read, unique
from obligations import contracts
from callers import callers


def expand(packet, answer):
    """Expand compact [label, reason, refs] triples for one changed input."""
    require(packet["required"] == [1] and len(packet["rows"]) == 1, "Expected one changed call")
    require(type(answer) is list and len(answer) == 3, "Give documentation, goal and compatibility")
    decision = {"probe":1}
    for axis, (label, reason, refs) in zip(LABELS, answer):
        decision[axis] = dict(label=label, reason=reason, evidence=[
            dict(side=s, path=p, start=i, end=j) for s,p,i,j in refs])
    return dict(measurement=packet["measurement"], decisions=[decision])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slot", type=Path)
    parser.add_argument("action", choices=("brief", "show", "search", "callers", "submit"))
    parser.add_argument("params", nargs="*")
    a = parser.parse_args()
    job = read(a.slot / "assignment.json", limit=2**21)
    packet, arm = job["packet"], job["arm"]
    review = Review(a.slot / "before", a.slot / "after", packet["intent"])
    _verify(review, packet)
    dest = a.slot / "answer.json"
    require(not dest.exists(), "Already submitted")
    event = dict(action=a.action, params=a.params)
    if a.action == "brief":
        result = dict(intent=review.intent, measured=packet["rows"][0], source=review.brief())
        if arm == "tools":
            result["contracts"] = contracts(review, packet)
            event["leads"] = digest(result["contracts"])
    elif a.action == "search":
        result = review.search(*a.params)
    elif a.action == "callers":
        result = callers(review, *a.params, limit=12)
    elif a.action == "show":
        side, path, start, end = a.params
        result = review.excerpt(side, path, int(start), int(end))
        result["lines"] = [f"{i} {s}" for i,s in enumerate(result["lines"], int(start))]
    else:
        response = expand(packet, json.loads(sys.stdin.read(262145), object_pairs_hook=unique))
        report = assess_contracts(review, packet, response)
        with dest.open("x", encoding="utf-8") as f:
            print(json.dumps(dict(response=response, report_hash=digest(report)), ensure_ascii=False), file=f)
        result = "submitted"
    with (a.slot / "events.jsonl").open("a", encoding="utf-8") as f:
        print(json.dumps(event), file=f)
    print(json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except (OSError, TypeError, ValueError, KeyError, RecursionError) as error:
        sys.exit(str(error)[:400])
