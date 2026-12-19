"""Two-round discovery session. The only execution steps are first and next with explicit trust."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from callers import callers
from discover import Review, digest, require
from discovery import challenge, suggest
from effects import assess, measure, _packet, _verify
from investigate import read, unique, validate_probes


def write(path, record):
    with path.open("x", encoding="utf8") as output:
        print(json.dumps(record, ensure_ascii=False, separators=(",", ":")), file=output)


def join(review, first, second):
    """Combine already-measured calls once without running the subject a third time."""
    _verify(review, first)
    _verify(review, second)
    require(len(first["rows"]) == 2 and len(second["rows"]) == 4, "Two plus four calls required")
    rows = [dict(row, probe=i) for i,row in enumerate(first["rows"] + second["rows"], 1)]
    probes = [r["call"] for r in rows]
    validate_probes(probes)
    return _packet(review, "measured", rows, probes)


def compact_call(item):
    root, module, function, args, kwargs = item
    return dict(import_root=root, module=module, function=function, args=args, kwargs=kwargs)


def expand(packet, answers):
    require(type(answers) is list, "Submit an array of decisions")
    return dict(measurement=packet["measurement"], decisions=[
        dict(probe=i, verdict=v, reason=r,
             evidence=[dict(side=s, path=p, start=a, end=b) for s,p,a,b in refs])
        for i,v,r,refs in answers])


def payload():
    return json.loads(sys.stdin.read(262145), object_pairs_hook=unique)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("slot", type=Path)
    p.add_argument("action", choices=("brief", "search", "show", "callers", "first", "next", "results", "submit"))
    p.add_argument("params", nargs="*")
    p.add_argument("--trust-code", action="store_true")
    a = p.parse_args()
    folder, action = a.slot, a.action
    job = read(folder / "assignment.json")
    review = Review(folder / "before", folder / "after", job["intent"])
    require(job["pin"] == review.pin, "Assignment drift")
    assisted = job["arm"] == "tools"
    require(a.trust_code == (action in ("first", "next")), "Use --trust-code only on first and next")
    output = {}
    if action == "brief":
        output = dict(arm=job["arm"], source=review.brief())
        if assisted:
            output["suggestions"] = suggest(review, limit=12)["candidates"]
    elif action == "search":
        output = review.search(*a.params)
    elif action == "show":
        side,path,start,end = a.params
        output = review.excerpt(side, path, int(start), int(end))
        output["lines"] = [f"{i} {s}" for i,s in enumerate(output["lines"], int(start))]
    elif action == "callers":
        require(assisted, "This slot has source search only")
        output = callers(review, *a.params, limit=12)
    elif action in ("first", "next"):
        dest = folder / (action + ".json")
        require(not dest.exists(), "Round already measured. Use results.")
        request = payload()
        require(type(request) is dict and set(request) == {"hypothesis", "calls"}, "Expected hypothesis and calls")
        claim, items = request["hypothesis"], request["calls"]
        require(type(claim) is str and claim.strip() and len(claim) <= 1000, "Give a short hypothesis")
        require(type(items) is list and len(items) == (2 if action == "first" else 4), "Wrong number of calls")
        probes = [compact_call(item) for item in items]
        if action == "next":
            prior = read(folder / "first.json", limit=2**21)["packet"]
            _verify(review, prior)
            validate_probes([row["call"] for row in prior["rows"]] + probes)
        packet = measure(review, dict(pin=review.pin, probes=probes), trusted=True)
        output = dict(hypothesis=claim, packet=packet)
        if action == "first" and assisted:
            output["challenge"] = challenge(review, packet, claim, limit=24)
        write(dest, output)
        if action == "next":
            output = join(review, prior, packet)
    else:
        first = read(folder / "first.json", limit=2**21)
        if action == "results" and not (folder / "next.json").exists():
            output = first
        else:
            second = read(folder / "next.json", limit=2**21)
            output = join(review, first["packet"], second["packet"])
            if action == "submit":
                response = expand(output, payload())
                result = assess(review, output, response)
                write(folder / "answer.json", dict(response=response, report_hash=digest(result)))
                output = "submitted"
    with (folder / "events.jsonl").open("a", encoding="utf8") as f:
        print(json.dumps([action, *a.params]), file=f)
    print(json.dumps(output, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except (OSError, TypeError, ValueError, KeyError, RecursionError) as error:
        sys.exit(str(error)[:400])
