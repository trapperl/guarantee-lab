"""Recheck the frozen inputs, submitted observations and nominated links."""
from types import SimpleNamespace

import plain
import records
from desk import COMMON, SIDES, digest, dump, ledger, perform, require
from effects import _observation
from verification import verify_impact

# The frozen v0.24 catalog plus the desk's own commands.
TOOLS = COMMON | {"tools", "brief", "files", "definitions", "grep", "show", "callers",
                  "paths", "suggest", "plan", "coverage", "challenge", "contracts",
                  "result", "probe", "impact"}


def caller_of(report):
    return report["downstream"]["rows"][0]["call"]


def target_of(meta):
    return (meta["root"], *meta["target"])


def check_submission(meta, files, arm, entry, folder=None, *, trusted=False):
    log = records.check_entry(meta, arm, entry, folder, trusted=trusted)
    if entry["answer"] is not None:
        changed = {path for side in SIDES for path in files[side]
                   if files["before"].get(path) != files["after"].get(path)}
        evidence = entry["answer"]["evidence"]
        require(all(path in files[side] for side, path, _, _ in evidence), "Unknown source")
        require(any(path in changed for _, path, _, _ in evidence), "No changed source cited")
    for index, event in enumerate(entry["events"]):
        if "rejected" in event:
            continue
        tool = event["tool"]
        require(tool in TOOLS, "Unknown tool")
        if folder is None and tool in ("start", "status"):
            job = records.assignment(meta, arm)
            actual = perform(None, job, entry["events"][:index], tool, event["args"])
            require(digest(actual) == event["digest"], f"Changed {tool} output")
        if event["tool"] == "call":
            for row in event["output"]:
                require(row.keys() == {"call", *SIDES}, "Bad plain row")
                for side in SIDES:
                    _observation(row[side])
    return log


def reproduce(row, repeats):
    """Compare serialized data so True, 1 and 1.0 remain different."""
    require(set(repeats) == set(SIDES), "Missing revision")
    stable = True
    for side in SIDES:
        require(type(repeats[side]) is list and len(repeats[side]) == 2, "Expected two replays")
        for result in repeats[side]:
            _observation(result)
            if dump(result) != dump(row[side]) or result["kind"] == "unknown":
                stable = False
    if not stable:
        return "unverified"
    return "same" if dump(row["before"]) == dump(row["after"]) else "changed"


def nominations(entry, meta, log):
    for direct, caller, _ in (entry["answer"] or {}).get("findings", []):
        if direct and records.address(log[direct-1]["call"]) == target_of(meta):
            if records.address(log[caller-1]["call"]) != target_of(meta):
                yield str(caller), log[direct-1], log[caller-1]


def rerun(review, meta, entry, *, trusted=False):
    """Replay every input twice per side. Trace nominations with the same tools for both arms."""
    require(trusted is True, "Trust required to run snapshots")
    log = ledger(entry["events"])
    observations = [{side: [plain.run(review.trees[side].root, row["call"]) for _ in range(2)]
                     for side in SIDES} for row in log]
    links = {key: records.witness(review, direct["call"], caller["call"], trusted=True)
             for key, direct, caller in nominations(entry, meta, log)}
    return dict(submission=digest(entry), observations=observations, links=links)


def verify_replays(meta, entry, log, saved):
    require(saved["submission"] == digest(entry), "Replays belong to a different submission")
    require(len(saved["observations"]) == len(log), "Replays missing")
    states = [reproduce(row, repeats) for row, repeats in zip(log, saved["observations"])]
    nominations_by_id = {k: (d, c) for k, d, c in nominations(entry, meta, log)}
    require(saved["links"].keys() == nominations_by_id.keys(), "Missing or extra trace request")
    links = {}
    context = SimpleNamespace(**meta)
    for key, (direct, caller) in nominations_by_id.items():
        link = saved["links"][key]
        packet, report = link["packet"], link["report"]
        records.verify_run(context, [], packet)
        require(len(packet["rows"]) == 1 and
                dump(packet["rows"][0]["call"]) == dump(direct["call"]), "Direct input mismatch")
        if report is None:
            require(not packet["required"], "Missing caller trace")
            links[key] = "no_direct_change"
            continue
        verify_impact(context, packet, report)
        require(len(report["rows"]) == 1 and dump(caller_of(report)) == dump(caller["call"]),
                "Caller input mismatch")
        consistent = all(dump(observed[side]) == dump(replayed[side])
                         for observed, replayed in ((direct, packet["rows"][0]),
                                                    (caller, report["downstream"]["rows"][0]))
                         for side in SIDES)
        links[key] = report["rows"][0]["relation"] if consistent else "observation_mismatch"
    return states, links


def replay_references(review, items, *, trusted=False):
    require(trusted is True, "Trust required to run snapshots")
    for item in items:
        original = item["report"]
        replay = records.witness(review, original["target"], caller_of(original), trusted=True)
        require(dump(replay) == dump({k: item[k] for k in ("packet", "report")}),
                "Reference changed on replay")


def replay_case(data, name, pair, folder, *, trusted=False):
    require(trusted is True, "Explicit trust required")
    meta = data["cases"][name]
    review = records.verify_source(folder, meta)
    replay_references(review, data["references"][name], trusted=True)
    result = {}
    for arm in records.ARMS:
        entry = pair[arm]
        log = check_submission(meta, data["manifest"][name], arm, entry, folder, trusted=True)
        result[arm] = rerun(review, meta, entry, trusted=True)
        verify_replays(meta, entry, log, result[arm])
    return result
