"""Replay every charged input, or score privately archived v0.26 repeats offline.

The primary endpoint is a reviewer's concern with a reproduced change on its
cited input. Neither independent adjudication nor follow-up enters this count.
"""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
import json
import os
from pathlib import Path
from statistics import median

import isolate
import prepare
import review
from review import SIDES, digest, dump, read, require
from checks import TOOLS
from effects import _observation


def observation(value):
    """Compare canonical JSON, including nested distinctions like True vs 1."""
    _observation(value)
    return None if value["kind"] == "unknown" else dump(value)


def classify(i, row, repeats):
    """Require agreement with the original on each side, even for Lab inputs."""
    require(type(repeats) is dict and set(repeats) == set(SIDES), "Missing side")
    before, after = original = [observation(row[s]) for s in SIDES]
    observed = "unknown" if None in original else "same" if before == after else "changed"
    fresh = []
    for side in SIDES:
        require(type(repeats[side]) is list and len(repeats[side]) == 2, "Expected two repeats")
        fresh.append([observation(value) for value in repeats[side]])
    reason = None
    if None in original or any(None in pair for pair in fresh):
        reason = "unknown"
    elif any(pair != [expected, expected] for pair, expected in zip(fresh, original)):
        reason = "inconsistent"
    return dict(id=i, call=digest(row["call"]), observed=observed, **repeats,
                comparable=reason is None, result=observed if reason is None else "unverified",
                reason=reason)


def record(raw, schedule, sources):
    # Validate the entire batch before launching a worker. Both arms use the
    # same immutable source trees and the same isolated plain runner.
    checked = {}
    tasks = []
    for slot, (case, _) in schedule.items():
        folder = sources / case
        job = raw[slot]["job"]
        if case not in checked:
            require(not folder.is_symlink() and not any((folder / s).is_symlink() for s in SIDES)
                    and not any(folder.rglob("__pycache__")), "Unexpected source tree")
            checked[case] = review.desk.inventory(folder)
        require(review.desk.pin(checked[case], job["intent"]) == job["pin"], "Source drift")
        for i, row in enumerate(review.ledger(raw[slot]["events"]), 1):
            review.approved(job, row["call"])
            tasks.append((slot, folder, i, row))

    def repeat(task):
        slot, folder, i, row = task
        results = {s: [isolate.run(folder / s, row["call"]) for _ in range(2)] for s in SIDES}
        return slot, classify(i, row, results)

    slots = {slot: [] for slot in schedule}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for slot, entry in pool.map(repeat, tasks):
            slots[slot].append(entry)
    return dict(raw=digest(raw), slots=slots, digest=digest(slots))


def verify_replays(raw, saved):
    """Check integrity, complete ID coverage and all derived classifications."""
    require(type(saved) is dict and set(saved) == {"raw", "slots", "digest"}
            and saved["raw"] == digest(raw), "Wrong review archive")
    slots = saved["slots"]
    require(type(slots) is dict and slots.keys() == raw.keys()
            and saved["digest"] == digest(slots), "Damaged replay archive")
    for slot, entries in slots.items():
        log = review.ledger(raw[slot]["events"])
        require(type(entries) is list and len(entries) == len(log), "Wrong input count")
        for i, (row, entry) in enumerate(zip(log, entries), 1):
            require(type(entry) is dict, "Invalid replay")
            expected = classify(i, row, {s: entry.get(s) for s in SIDES})
            require(dump(entry) == dump(expected), "Replay does not match ledger or observations")


def details(review_record, entries):
    """Count logged requests including rejections. Successful submits are separate."""
    events, submitted = review_record["events"], review_record["submission"]
    answer = submitted["answer"] if submitted else dict(status="missing", input=0)
    cited = entries[answer["input"] - 1]["result"] if answer["input"] else None
    alert = answer["status"] == "concern"
    start = next((e["started"] for e in events if e["tool"] == "start" and "rejected" not in e), None)
    seconds = None
    if start and submitted:
        seconds = (datetime.fromisoformat(submitted["submitted"]) -
                   datetime.fromisoformat(start)).total_seconds()
        require(seconds >= 0, "Invalid review duration")

    observed = Counter(e["observed"] for e in entries)
    results = Counter(e["result"] for e in entries)
    reasons = Counter(e["reason"] for e in entries)
    accepted = Counter(e["tool"] for e in events if "rejected" not in e)
    # An unrecognized request name can contain free text. Keep it out of totals.
    rejected = Counter(e["tool"] if e["tool"] in TOOLS or e["tool"] == "submit" else "other"
                       for e in events if "rejected" in e)
    return dict(status=answer["status"], input=answer["input"], cited_result=cited,
                primary=int(alert and cited == "changed"),
                unverified_alerts=int(alert and cited == "unverified"),
                unchanged_alerts=int(alert and cited == "same"),
                inputs=len(entries), observed_unknown=observed["unknown"],
                observed_changed=observed["changed"], observed_same=observed["same"],
                comparable=results["same"] + results["changed"],
                changed=results["changed"], same=results["same"], unverified=results["unverified"],
                unknown=reasons["unknown"], inconsistent=reasons["inconsistent"],
                attempts=len(events), rejected=sum(rejected.values()),
                run_attempts=sum(e["tool"] in review.RUN for e in events),
                run_rejected=sum(rejected[t] for t in review.RUN),
                tools=dict(accepted), rejected_tools=dict(rejected), elapsed_seconds=seconds)


def arm_totals(rows):
    counts = ("primary", "unverified_alerts", "unchanged_alerts", "inputs", "observed_unknown",
              "observed_changed", "observed_same", "comparable", "changed", "same", "unverified",
              "unknown", "inconsistent", "attempts", "rejected", "run_attempts", "run_rejected")
    totals = {key: sum(r[key] for r in rows) for key in counts}
    statuses = ("concern", "quiet", "blocked", "uncertain", "missing")
    elapsed = [r["elapsed_seconds"] for r in rows if r["elapsed_seconds"] is not None]
    for key in ("tools", "rejected_tools"):
        counts_by_tool = Counter()
        for r in rows:
            counts_by_tool.update(r[key])
        totals[key] = dict(counts_by_tool)
    return dict(n=len(rows), **totals,
                statuses={s: sum(r["status"] == s for r in rows) for s in statuses},
                reviews_with_change=sum(r["changed"] > 0 for r in rows),
                reviews_with_comparable=sum(r["comparable"] > 0 for r in rows),
                elapsed_seconds=dict(n=len(elapsed), total=round(sum(elapsed), 3),
                                     median=round(median(elapsed), 3) if elapsed else None))


def totals(rows):
    arms = {arm: arm_totals([r for r in rows if r["arm"] == arm]) for arm in ("plain", "lab")}
    pairs = {}
    for r in rows:
        pairs.setdefault(r["case"], {})[r["arm"]] = r["primary"]
    outcomes = Counter((p["lab"], p["plain"]) for p in pairs.values())
    paired = dict(n=len(pairs), wins=outcomes[1, 0], losses=outcomes[0, 1],
                  ties=outcomes[1, 1] + outcomes[0, 0], both=outcomes[1, 1], neither=outcomes[0, 0])
    return dict(arms=arms, paired=paired)


def summarize(raw, saved, cases, schedule):
    verify_replays(raw, saved)
    slots = {slot: dict(case=case, project=cases[case]["repo"], arm=arm,
                        **details(raw[slot], saved["slots"][slot]))
             for slot, (case, arm) in schedule.items()}
    rows = list(slots.values())
    projects = {p: totals([r for r in rows if r["project"] == p])
                for p in sorted({r["project"] for r in rows})}
    return dict(**totals(rows), projects=projects, slots=slots)


def main():
    import archive

    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("raw", type=Path)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--replays", type=Path, help="Verify saved repeats without executing code")
    mode.add_argument("--record", type=Path, help="Create a new private replay archive")
    parser.add_argument("--sources", type=Path, help="Pinned source directory keyed by case")
    parser.add_argument("--execute-isolated", action="store_true")
    parser.add_argument("--json", action="store_true", help="Include private project and slot details")
    args = parser.parse_args()
    if bool(args.record) != bool(args.sources) or bool(args.record) != args.execute_isolated:
        parser.error("Use --record, --sources and --execute-isolated together")
    raw = read(args.raw)
    archive.verify(raw)
    cases = prepare.roster()
    schedule = prepare.schedule(cases)
    if args.record:
        require(not args.record.exists(), "Replay archive already exists")
        saved = record(raw, schedule, args.sources)
        with open(args.record, "x", encoding="utf-8",
                  opener=lambda path, flags: os.open(path, flags, 0o600)) as f:
            print(dump(saved), file=f)
    else:
        saved = read(args.replays)
    result = summarize(raw, saved, cases, schedule)
    if not args.json:
        result = {key: result[key] for key in ("arms", "paired")}
    print(json.dumps(result, indent=2, sort_keys=True, allow_nan=False))


if __name__ == "__main__":
    main()
