"""Shared study desk. Only assignments with the add-on load the library."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

import plain

BUDGET = 12
SIDES = ("before", "after")
COMMON = {"start", "status", "call"}
RUN = {"probe", "impact", "call"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(pairs):
    data = dict(pairs)
    require(len(data) == len(pairs), "Repeated JSON key")
    return data


def dump(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)


def digest(value):
    return hashlib.sha256(dump(value).encode()).hexdigest()


def read(path):
    return json.loads(path.read_bytes(), object_pairs_hook=unique)


def save(path, value):
    with path.open("x", encoding="utf-8") as f:
        print(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False), file=f)


def inventory(folder):
    result = {}
    for side in SIDES:
        root = folder / side
        files = {}
        for f in sorted(root.rglob("*")):
            require(not f.is_symlink(), "Linked source")
            if f.is_file() and "__pycache__" not in f.parts:
                files[f.relative_to(root).as_posix()] = hashlib.sha256(f.read_bytes()).hexdigest()
        require(files, "Missing source")
        result[side] = files
    return result


def pin(files, intent):
    return digest(["v0.18", intent, {s:digest(files[s]) for s in SIDES}])


def inputs(job, args):
    raw = args["calls"]
    require(type(raw) is list and 1 <= len(raw) <= 6, "Use one to six calls per request")
    calls = []
    for row in raw:
        require(type(row) is list and len(row) in (3, 4), "Use [module, function, args, optional kwargs]")
        call = dict(import_root=job["root"], module=row[0], function=row[1],
                    args=row[2], kwargs=row[3] if len(row) == 4 else {})
        plain.check(call)
        calls.append(call)
    return calls


def rows(event):
    if "output" not in event:
        return []
    if event["tool"] == "call":
        return event["output"]
    result = event["output"]["result"]
    return result.get("downstream", result)["rows"]


def ledger(events):
    return [row for e in events for row in rows(e)]


def validate(answer, log, folder=None):
    require(type(answer) is dict and answer.keys() == {"status", "findings", "evidence", "note"},
            "Expected status, findings, evidence and note")
    findings = answer["findings"]
    require(type(findings) is list and len(findings) <= BUDGET and
            answer["status"] in (("found",) if findings else ("none", "uncertain")), "Invalid status")
    require(type(answer["note"]) is str and 0 < len(answer["note"].strip()) <= 1200, "Supply a short note")
    seen = set()
    for direct, caller, reason in findings:
        require(type(direct) is type(caller) is int and 0 <= direct <= len(log) and
                1 <= caller <= len(log) and direct != caller, "Check input numbers")
        require(type(reason) is str and 0 < len(reason.strip()) <= 600, "Explain each effect briefly")
        call = log[caller-1]["call"]
        key = (call["module"], call["function"])
        require(key not in seen, "One finding per caller")
        seen.add(key)
    evidence = answer["evidence"]
    require(type(evidence) is list and 1 <= len(evidence) <= 16, "Cite 1 to 16 ranges")
    hashes = []
    for side, path, start, end in evidence:
        require(side in SIDES and type(path) is str and path and not Path(path).is_absolute()
                and ".." not in Path(path).parts and type(start) is type(end) is int
                and 1 <= start <= end < start+80, "Invalid source range")
        if folder:
            lines = (folder / side / path).read_text(encoding="utf-8-sig").splitlines()
            excerpt = lines[start-1:end]
            require(end <= len(lines) and any(line.strip() for line in excerpt), "Check source lines")
            hashes.append(digest(excerpt))
    return hashes


def lab_action(folder, job, events, tool, args, trusted):
    require(job["arm"] == "lab", "Unavailable tool")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
    from discover import Review
    from session import AgentSession
    review = Review(folder / "before", folder / "after", job["intent"])
    require(review.pin == job["pin"], "Review changed")
    prior = [e["output"]["result"] for e in events if e["tool"] in ("probe", "impact") and "output" in e]
    budget = BUDGET - sum(len(rows(e)) for e in events if e["tool"] == "call")
    session = AgentSession(review, budget=budget, trusted=trusted, records=prior)
    if tool == "tools":
        require(not args, "tools takes no arguments")
        return session.tools()
    if tool in ("probe", "impact"):
        args = dict(args)
        args["probes"] = inputs(job, args)
        del args["calls"]
    return session.invoke(tool, args)


def perform(folder, job, events, tool, args, *, trusted=False):
    require(type(args) is dict and type(trusted) is bool, "Invalid request")
    require(tool in COMMON or job["arm"] == "lab", "Unavailable tool")
    log = ledger(events)
    remaining = BUDGET - len(log)
    if tool == "start":
        require(not args, "No arguments expected")
        return dict(job, remaining=remaining)
    if tool == "status":
        require(not args, "No arguments expected")
        return dict(remaining=remaining, calls=[dict(id=i, call=r["call"]) for i,r in enumerate(log,1)])
    if tool in RUN:
        require(trusted, "Add --trust-code only for approved snapshots and inputs")
        require(args.keys() == ({"run", "probe", "calls"} if tool == "impact" else {"calls"}),
                "Expected calls, plus run and probe for impact")
        calls = inputs(job, args)
        require(len(calls) <= remaining, f"Only {remaining} input(s) left")
        if tool == "call":
            return [dict(call=c, before=plain.run(folder / "before", c),
                         after=plain.run(folder / "after", c)) for c in calls]
    return lab_action(folder, job, events, tool, args, trusted)


def history(folder):
    f = folder / "events.jsonl"
    if not f.exists():
        return []
    return [json.loads(line, object_pairs_hook=unique) for line in f.read_bytes().splitlines()]


def append(folder, item):
    with (folder / "events.jsonl").open("a", encoding="utf-8") as f:
        print(json.dumps(item, allow_nan=False, separators=(",", ":")), file=f)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("tool")
    p.add_argument("args", nargs="?", default="{}")
    p.add_argument("--trust-code", action="store_true")
    a = p.parse_intermixed_args()
    folder = a.folder
    job = read(folder / "job.json")
    require(pin(inventory(folder), job["intent"]) == job["pin"], "Source drift")
    dest = folder / "answer.json"
    require(not dest.exists(), "Already submitted")
    events = history(folder)
    log = ledger(events)
    try:
        raw = sys.stdin.read(65537) if a.args == "-" else a.args
        require(len(raw) <= 65536, "Request too large")
        args = json.loads(raw, object_pairs_hook=unique)
        dump(args)
        if a.tool == "submit":
            hashes = validate(args, log, folder)
            save(dest, dict(job=digest(job), answer=args, citations=hashes, history=digest(events)))
            print("submitted")
            return
        output = perform(folder, job, events, a.tool, args, trusted=a.trust_code)
        event = dict(tool=a.tool, args=args, trusted=a.trust_code, digest=digest(output))
        if a.tool in RUN:
            event["output"] = output
            count = len(rows(event))
            output = dict(ids=list(range(len(log)+1, len(log)+count+1)),
                          remaining=BUDGET-len(log)-count, output=output)
    except (ValueError, TypeError, KeyError, RecursionError, OSError) as exc:
        append(folder, dict(tool=a.tool, rejected=type(exc).__name__))
        raise
    append(folder, event)
    print(json.dumps(output, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
        sys.exit(str(error)[:400])
