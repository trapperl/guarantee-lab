"""Read one isolated pair of observations, explore sources and submit one explanation."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from callers import callers
from discover import Review, digest, dump, require
from effects import _verify
from impact import plan_impact
from investigate import read, unique, validate_evidence

LABELS = ("propagated", "absorbed", "bypassed", "independent", "other", "uncertain")


def validate(answer, review=None):
    require(type(answer) is dict and answer.keys() == {"label", "route", "reason", "evidence"},
            "Expected label, route, reason and evidence")
    require(answer["label"] in LABELS, "Unknown label")
    route = answer["route"]
    require(type(route) is list and len(route) <= 12 and
            all(type(f) is str and f.isidentifier() and len(f) <= 128 for f in route), "Invalid route")
    text = answer["reason"]
    require(type(text) is str and text.strip() and len(text) <= 1200, "Give a short reason")
    refs = answer["evidence"]
    require(type(refs) is list and 1 <= len(refs) <= 6, "Cite one to six ranges")
    citations = [dict(side=s,path=p,start=i,end=j) for s,p,i,j in refs]
    if review:
        return validate_evidence(review, citations, maximum=6)
    return citations


def brief(review, job):
    packet = job["packet"]
    result = dict(intent=review.intent, target=packet["rows"][0], caller=job["downstream"]["rows"][0],
                  changed_files=review.paths)
    if job["arm"] == "tools":
        plan = plan_impact(review, packet)
        result["paths"] = [p for p in plan["paths"] if all(
            result["caller"]["call"][k] == v for k,v in p["entry"].items())]
        result["trace"] = job["trace"]
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slot", type=Path)
    parser.add_argument("action", choices=("brief", "show", "search", "callers", "diff", "submit"))
    parser.add_argument("params", nargs="*")
    a = parser.parse_args()
    job = read(a.slot / "assignment.json")
    r = Review(a.slot / "before", a.slot / "after", job["packet"]["intent"])
    for k in ("packet", "downstream"):
        _verify(r, job[k])
    dest = a.slot / "answer.json"
    require(not dest.exists(), "Already submitted")
    event = dict(action=a.action, params=a.params)
    if a.action == "brief":
        result = brief(r, job)
        event["digest"] = digest(result)
    elif a.action == "diff":
        result = r.brief()
    elif a.action == "search":
        result = r.search(*a.params)
    elif a.action == "callers":
        result = callers(r, *a.params, limit=12)
    elif a.action == "show":
        side, path, start, end = a.params
        result = r.excerpt(side, path, int(start), int(end))
        result["lines"] = [f"{i} {s}" for i,s in enumerate(result["lines"], int(start))]
    else:
        answer = json.loads(sys.stdin.read(262145), object_pairs_hook=unique)
        refs = validate(answer, r)
        with dest.open("x", encoding="utf-8") as f:
            print(json.dumps(dict(answer=answer, evidence_hash=digest(refs), job=digest(job)),
                             ensure_ascii=False), file=f)
        result = "submitted"
    with (a.slot / "events.jsonl").open("a", encoding="utf-8") as f:
        print(json.dumps(event), file=f)
    print(json.dumps(result))


if __name__ == "__main__":
    try:
        main()
    except (OSError, TypeError, ValueError, KeyError, RecursionError) as error:
        sys.exit(str(error)[:400])
