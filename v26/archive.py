"""Collect private v0.26 review records without executing reviewed code.

Collection checks source ranges and reproduces static queries from pinned files.
Offline verification needs only the archive, roster and schedule. For citations
and source-dependent queries it can check references and digest syntax, not
recompute the digests. Keep the original archive private and immutable.
"""
import argparse
from datetime import datetime, timedelta
import json
import os
from pathlib import Path
import re
from types import SimpleNamespace

import prepare
import review
from review import BUDGET, HERE, RUN, SIDES, desk, digest, dump, read, require
from checks import TOOLS
from effects import _observation
from verification import verify_run


def _assignments():
    cases = prepare.roster()
    slots = prepare.schedule(cases)
    require(dump(slots) == dump(read(HERE / "schedule.json")), "Schedule drift")
    return {slot: (prepare.job(cases[name], arm), cases[name]["files"])
            for slot, (name, arm) in slots.items()}


def _time(value):
    require(type(value) is str, "Missing timestamp")
    instant = datetime.fromisoformat(value)
    require(instant.utcoffset() == timedelta(0), "Expected UTC timestamp")
    return instant


def _hash(value):
    return type(value) is str and re.fullmatch("[0-9a-f]{64}", value)


def _target(prior, args, tool):
    number = args["run"]
    require(type(number) is int and 1 <= number <= len(prior), "Invalid Lab run")
    packet = prior[number - 1]
    if tool in ("plan", "coverage", "impact"):
        probe = args.get("probe", 1)
        require("downstream" not in packet and type(probe) is int and probe in packet["required"],
                "Expected a changed direct probe")
    return packet


def _execution(job, event, prior, remaining):
    tool, args, output = event["tool"], event["args"], event["output"]
    require(args.keys() == ({"calls", "run", "probe"} if tool == "impact" else {"calls"}),
            "Wrong call arguments")
    calls = desk.inputs(job, args)
    for call in calls:
        review.approved(job, call)
    remaining -= len(calls)
    require(remaining >= 0, "Input budget exceeded")
    require(event["digest"] == digest(output), "Output digest mismatch")
    if tool == "call":
        require(type(output) is list, "Invalid ordinary output")
        for row in output:
            require(type(row) is dict and row.keys() == {"call", *SIDES}, "Invalid ordinary row")
            for side in SIDES:
                _observation(row[side])
    else:
        require(type(output) is dict and output.keys() == {"run", "remaining", "result"}
                and type(output["run"]) is type(output["remaining"]) is int
                and output["run"] == len(prior) + 1 and output["remaining"] == remaining,
                "Lab run or budget mismatch")
        run = output["result"]
        verify_run(SimpleNamespace(**job), prior, run)
        require(("downstream" in run) == (tool == "impact"), "Wrong Lab record type")
        if tool == "impact":
            packet = _target(prior, args, tool)
            require(run["measurement"] == packet["measurement"] and run["probe"] == args["probe"],
                    "Impact target mismatch")
        prior.append(run)
    require(dump(calls) == dump([row["call"] for row in desk.rows(event)]), "Input mismatch")
    return remaining


def _history(folder, job, events):
    require(type(events) is list, "Invalid event log")
    prior, remaining, ended, started = [], BUDGET, None, False
    for index, event in enumerate(events):
        require(type(event) is dict and type(event.get("tool")) is str, "Malformed event")
        tool = event["tool"]
        start = _time(event["started"])
        require(ended is None or start >= ended, "Out-of-order requests")
        ended = _time(event["ended"])
        require(ended >= start, "Negative duration")
        common = {"tool", "started", "ended"}
        require(index or tool == "start", "Missing initial start")
        if "rejected" in event:
            require(event.keys() == common | {"rejected"} and type(event["rejected"]) is str
                    and event["rejected"].isidentifier(), "Invalid rejection")
            continue
        require(started or tool == "start", "No successful start")
        started = True
        require(tool in TOOLS and (tool in desk.COMMON or job["arm"] == "lab"), "Unavailable tool")
        require(event.keys() == common | {"args", "digest"} | ({"output"} if tool in RUN else set())
                and type(event["args"]) is dict and _hash(event["digest"]), "Malformed request")
        args = event["args"]
        if tool in RUN:
            remaining = _execution(job, event, prior, remaining)
            continue
        if tool in ("plan", "coverage", "contracts", "challenge", "result"):
            target = _target(prior, args, tool)
            if tool == "result":
                require(args.keys() == {"run"} and digest(target) == event["digest"], "Wrong result")
        if tool in ("tools", "brief"):
            require(not args, "Unexpected arguments")
        if folder is not None or tool in ("start", "status"):
            # Only static commands reach this branch. Execution stays disabled.
            actual = desk.perform(folder, job, events[:index], tool, args, trusted=False)
            require(event["digest"] == digest(actual), "Static response drift")
    return ended if started else None


def _entry(entry, job, files, folder=None):
    require(type(entry) is dict and entry.keys() == {"job", "events", "submission"}
            and dump(entry["job"]) == dump(job), "Wrong assignment")
    events, sub = entry["events"], entry["submission"]
    ended = _history(folder, job, events)
    if sub is None:
        return
    require(type(sub) is dict and sub.keys() == {"answer", "job", "history", "citations", "submitted"}
            and sub["job"] == digest(job) and sub["history"] == digest(events), "Submission drift")
    require(ended is not None and _time(sub["submitted"]) >= ended, "Invalid submission time")
    answer, citations = sub["answer"], sub["citations"]
    review.validate(None, events, answer)
    evidence = answer["evidence"]
    require(type(citations) is list and len(citations) == len(evidence)
            and all(map(_hash, citations)), "Invalid citation digests")
    require(all(type(ref) is list and ref[1] in files[ref[0]] for ref in evidence),
            "Citation outside the manifest")
    require(any(files["before"].get(path) != files["after"].get(path) for _, path, _, _ in evidence),
            "Missing changed file citation")
    if folder is not None:
        require(review.validate(folder, events, answer) == citations, "Citation drift")


def verify(raw):
    """Audit all slots, including unfinished reviews, without the snapshots."""
    assignments = _assignments()
    require(type(raw) is dict and raw.keys() == assignments.keys(), "Missing or extra slots")
    for slot, (job, files) in assignments.items():
        try:
            _entry(raw[slot], job, files)
        except (KeyError, TypeError, IndexError, RecursionError) as error:
            raise ValueError("Malformed record") from error


def collect(rooms: Path):
    """Return unmodified desk records, retaining every scheduled slot."""
    assignments = _assignments()
    require(not rooms.is_symlink() and {p.name for p in rooms.iterdir()} == assignments.keys(),
            "Unexpected review rooms")
    raw = {}
    for slot, (job, files) in assignments.items():
        folder = rooms / slot
        require(not folder.is_symlink() and all(not (folder / name).is_symlink()
                for name in (*SIDES, "job.json", "answer.json", "events.jsonl")), "Linked review data")
        require(desk.inventory(folder) == files, "Source drift")
        answer = folder / "answer.json"
        submission = read(answer) if answer.exists() else None
        require(not answer.exists() or type(submission) is dict, "Malformed submission")
        entry = dict(job=read(folder / "job.json"), events=desk.history(folder), submission=submission)
        _entry(entry, job, files, folder)
        raw[slot] = entry
    return raw


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("rooms", type=Path)
    parser.add_argument("dest", type=Path)
    args = parser.parse_args()
    raw = collect(args.rooms)
    with open(args.dest, "x", encoding="utf-8", opener=lambda p, flags: os.open(p, flags, 0o600)) as f:
        json.dump(raw, f, allow_nan=False, separators=(",", ":"))
        f.write("\n")
    submitted = sum(entry["submission"] is not None for entry in raw.values())
    print(dump(dict(slots=len(raw), submitted=submitted, missing=len(raw) - submitted)))


if __name__ == "__main__":
    main()
