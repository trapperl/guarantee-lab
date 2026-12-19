"""Audit discovery reviews offline, optionally verify sources or replay trusted calls."""
import argparse
import json
from pathlib import Path
import shutil
from types import SimpleNamespace

from session import Review, read, digest, require, assess, join, suggest, challenge, measure, write
from discover import dump, Tree
from effects import _decisions, _observation
from investigate import observe
from replay import fetch

ROOT = Path(__file__).resolve().parent
TRIAL = ROOT / "trial"
ARMS = ("base", "tools")


def load(path):
    return read(path, limit=8 * 1024**2)


def inputs(trial=TRIAL):
    seal = load(trial / "freeze.json")
    data = [load(trial / (k + ".json")) for k in ("cases", "targets", "manifest")]
    cases, targets, manifest = data
    require(seal == dict(zip(("cases", "targets", "manifest"), map(digest, data))), "Inputs changed")
    require(cases.keys() == targets.keys() == manifest.keys() and len(cases) == 28, "Missing cases")
    for name, meta in cases.items():
        trees = manifest[name]
        identity = {s:digest(trees[s]) for s in ("before", "after")}
        require(meta["pin"] == digest(["v0.18", meta["intent"], identity]), "Input pin mismatch")
        require(set(trees) == set(identity) | ({"fix"} if meta["fix"] else set()), "Missing revision")
    return cases, targets, manifest


def download(directory):
    cases, _, manifest = inputs()
    fetch(directory, dict(revisions=cases, manifest={
        n:m for n,m in manifest.items() if cases[n]["repo"]}))
    for name, meta in cases.items():
        if not meta["repo"]:
            shutil.copytree(ROOT / "fixtures" / name, directory / name)
            source(directory, name, meta, manifest[name])


def source(directory, name, meta, trees):
    for side, expected in trees.items():
        require(Tree(directory / name / side).hashes == expected, f"Source mismatch {name}/{side}")
    review = Review(directory / name / "before", directory / name / "after", meta["intent"])
    require(review.pin == meta["pin"], "Wrong review")
    return review


def prepare(directory, destination):
    cases, _, manifest = inputs()
    destination.mkdir(parents=True)
    for name, meta in cases.items():
        review = source(directory, name, meta, manifest[name])
        for arm in ARMS:
            slot = destination / (name + "-" + arm)
            for side in ("before", "after"):
                for path in manifest[name][side]:
                    dest = slot / side / path
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(directory / name / side / path, dest)
            write(slot / "assignment.json", dict(arm=arm, intent=review.intent, pin=review.pin))


def matches(review, first, second):
    initial = suggest(review, limit=12)["candidates"]
    followup = challenge(review, first["packet"], first["hypothesis"], limit=24)
    if "challenge" in first:
        require(dump(first["challenge"]) == dump(followup), "Different challenge at collection")
    result = []
    for offset, batch, options in ((0, first, initial), (2, second, followup["candidates"])):
        index = {dump(c["call"]):c["id"] for c in options}
        pairs = [[offset + r["probe"], index[dump(r["call"])]] for r in batch["packet"]["rows"]
                 if dump(r["call"]) in index]
        result.append(dict(count=len(options), digest=digest(options), matches=pairs))
    return result


def check_events(events, arm):
    actions = [event[0] for event in events]
    require(actions[0] == "brief" and actions[-1] == "submit", "Incomplete session")
    require([a for a in actions if a in ("first", "next", "submit")] == ["first", "next", "submit"],
            "Wrong round order")
    require(("callers" in actions) == (arm == "tools"), "Incorrect tools arm")


def collect(directory, trial=TRIAL):
    cases, _, _ = inputs(trial)
    records = {}
    for name, meta in cases.items():
        records[name] = {}
        for arm in ARMS:
            slot = directory / (name + "-" + arm)
            review = Review(slot / "before", slot / "after", meta["intent"])
            require(review.pin == meta["pin"] and load(slot / "assignment.json") ==
                    dict(arm=arm, intent=review.intent, pin=review.pin), f"Assignment drift {slot}")
            events = [json.loads(s) for s in (slot / "events.jsonl").read_text().splitlines()]
            check_events(events, arm)
            first, second, answer = [load(slot / (k + ".json")) for k in ("first", "next", "answer")]
            packet = join(review, first["packet"], second["packet"])
            require(digest(assess(review, packet, answer["response"])) == answer["report_hash"],
                    "Decision or evidence mismatch")
            require(("challenge" in first) == (arm == "tools"), "Wrong challenge arm")
            offers = matches(review, first, second) if arm == "tools" else []
            first.pop("challenge", None)
            records[name][arm] = dict(events=events, first=first, next=second, offers=offers, **answer)
    (trial / "reviews").mkdir()
    for name, item in records.items():
        write(trial / "reviews" / (name + ".json"), item)
    write(trial / "submissions.json", {k:digest(v) for k,v in records.items()})


def reviews(trial=TRIAL):
    records = {p.stem:load(p) for p in (trial / "reviews").glob("*.json")}
    require({n:digest(v) for n,v in records.items()} == load(trial / "submissions.json"),
            "Submissions changed")
    return records


def observe_repairs(directory, *, trusted=False, trial=TRIAL):
    require(trusted is True and directory is not None, "Need trusted sources to run repairs")
    cases, _, manifest = inputs(trial)
    records = reviews(trial)
    repairs = {}
    for name, meta in cases.items():
        if not meta["fix"]:
            continue
        review = source(directory, name, meta, manifest[name])
        root = directory / name / "fix"
        repairs[name] = {}
        for arm in ARMS:
            entry = records[name][arm]
            packet = join(review, entry["first"]["packet"], entry["next"]["packet"])
            repairs[name][arm] = [observe(root, r["call"]) for r in packet["rows"]]
        require(Tree(root).hashes == manifest[name]["fix"], "Repair drift")
    return repairs


def inspect(review, entry, arm, *, sources=False, trusted=False):
    check_events(entry["events"], arm)
    first, second = entry["first"], entry["next"]
    for batch in (first, second):
        claim = batch["hypothesis"]
        require(type(claim) is str and claim.strip() and len(claim) <= 1000, "Missing hypothesis")
    packet = join(review, first["packet"], second["packet"])
    decisions = _decisions(packet, entry["response"])
    if sources:
        report = assess(review, packet, entry["response"])
        require(digest(report) == entry["report_hash"], "Different assessment")
        expected = matches(review, first, second) if arm == "tools" else []
        require(dump(expected) == dump(entry["offers"]), "Different suggestions")
    if trusted:
        require(sources and trusted is True, "Need sources for execution")
        actual = measure(review, dict(pin=review.pin, probes=[r["call"] for r in packet["rows"]]),
                         trusted=True)
        for old, new in zip(packet["rows"], actual["rows"]):
            require(dump(old) == dump(new), f'Replay mismatch at probe {old["probe"]}: {new}')
    return packet, decisions


def score(meta, target, entry, judgment, packet, decisions, repairs):
    rows = packet["rows"]
    changed = set(packet["required"])
    if meta["fix"]:
        require(len(repairs) == 6, "Missing repairs")
        for obs in repairs:
            _observation(obs)
    else:
        require(not repairs, "Unexpected repair")
    eligible = {r["probe"] for r in rows if r["comparison"] == "changed" and
                (not repairs or dump(repairs[r["probe"]-1]) == dump(r["before"]))}
    require(set(judgment) == {"witness", "regression", "intended", "note"} and
            judgment["note"].strip(), "Missing judgment")
    for field in ("witness", "regression", "intended"):
        ids = judgment[field]
        require(all(type(i) is int for i in ids) and ids == sorted(set(ids)), "Invalid IDs")
        if field == "witness":
            require(set(ids) <= eligible and (not ids or target["label"] == "regression"),
                    "Witness did not qualify")
        else:
            allowed = judgment["witness"] if field == "regression" else changed
            require(all(i in allowed and decisions[i]["verdict"] == field for i in ids),
                    "Wrong verdict or probe")
    require(not judgment["intended"] or target["label"] == "intended" or target.get("intended"),
            "No intended target")
    return dict(**judgment, first=any(i <= 2 for i in judgment["witness"]),
                alerts=[n for n,d in decisions.items() if d["verdict"] == "regression"],
                unresolved=[n for n,d in decisions.items() if d["verdict"] == "unresolved"],
                changed=sorted(changed), unknown=[r["probe"] for r in rows if r["comparison"] == "unknown"],
                matches=[i for offer in entry["offers"] for i,_ in offer["matches"]])


def audit(directory=None, *, trusted=False, trial=TRIAL):
    require(type(trusted) is bool and (directory is not None or not trusted),
            "Execution requires an explicit source directory")
    cases, targets, manifest = inputs(trial)
    records = reviews(trial)
    repairs, judgments = [load(trial / (key + ".json")) for key in ("repairs", "judgments")]
    require(load(trial / "scoring.json") == dict(repairs=digest(repairs), judgments=digest(judgments)),
            "Scoring records changed")
    require(cases.keys() == records.keys() == judgments.keys(), "Missing reviews")
    require(repairs.keys() == {k for k,v in cases.items() if v["fix"]}, "Repair coverage mismatch")
    results = {}
    for name, meta in cases.items():
        review = (source(directory, name, meta, manifest[name]) if directory is not None
                  else SimpleNamespace(pin=meta["pin"], intent=meta["intent"]))
        require(records[name].keys() == judgments[name].keys() == set(ARMS), "Missing arm")
        results[name] = {}
        for arm in ARMS:
            entry = records[name][arm]
            try:
                packet, decisions = inspect(review, entry, arm, sources=directory is not None, trusted=trusted)
                results[name][arm] = score(meta, targets[name], entry, judgments[name][arm], packet,
                                           decisions, repairs[name][arm] if meta["fix"] else [])
            except ValueError as error:
                raise ValueError(f"{name}/{arm}: {error}") from error
    if trusted:
        actual = observe_repairs(directory, trusted=True, trial=trial)
        require(dump(actual) == dump(repairs), "Repair observations changed")
    return results


def summarize(cases, targets, results):
    summary = {}
    for group in ("historical", "upstream", "fixture"):
        for label in ("regression", "intended", "same"):
            names = [n for n,c in cases.items() if c["group"] == group and targets[n]["label"] == label]
            if not names:
                continue
            paired = {}
            for key in ("first", "witness", "regression", "intended", "alerts"):
                paired[key] = {arm + "_only":[n for n in names
                              if results[n][arm][key] and not results[n][other][key]]
                               for arm,other in (ARMS, ARMS[::-1])}
            group_results = {"cases":len(names), "paired":paired}
            for arm in ARMS:
                entries = [results[n][arm] for n in names]
                by_case = {k:sum(bool(e[k]) for e in entries)
                           for k in ("first", "witness", "regression", "intended", "alerts")}
                by_call = {k:sum(len(e[k]) for e in entries)
                           for k in ("changed", "unresolved", "unknown", "matches")}
                group_results[arm] = dict(**by_case, **by_call)
            summary[group + "/" + label] = group_results
    return summary


def show_case(name, meta, target, result):
    print(name, meta["intent"])
    print("Target", target.get("target") or target.get("regression") or target.get("reasons") or target["label"])
    record = reviews()[name]
    repairs = load(TRIAL / "repairs.json").get(name, {})
    for arm in ARMS:
        data = record[arm]
        print("\n", arm.upper(), result[arm]["note"])
        answers = {d["probe"]:d for d in data["response"]["decisions"]}
        for offset, key in ((0, "first"), (2, "next")):
            print(key, data[key]["hypothesis"])
            for row in data[key]["packet"]["rows"]:
                i = row["probe"] + offset
                call = row["call"]
                print(i, call["function"], dump(call["args"]), dump(call["kwargs"]))
                print("  ", dump(row["before"]), "->", dump(row["after"]))
                if repairs:
                    print("   repair", dump(repairs[arm][i-1]))
                if i in answers:
                    print("  ", answers[i]["verdict"], answers[i]["reason"])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path, help="Check pinned sources, evidence and suggestions")
    p.add_argument("--fetch", action="store_true", help="Fetch sources into an empty --sources directory")
    p.add_argument("--trust-code", action="store_true", help="Execute reviewed projects and later repairs")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--collect", nargs=2, type=Path, metavar=("SLOTS", "DEST"),
                      help="Save a fresh set of completed reviews to a new directory")
    mode.add_argument("--prepare", type=Path, help="Create fresh reviewer slots from --sources")
    mode.add_argument("--case", choices=inputs()[0].keys())
    mode.add_argument("--json", action="store_true")
    args = p.parse_args()
    if args.collect:
        if args.fetch or args.sources or args.trust_code:
            p.error("Collect uses the source files in the reviewer slots and never executes them")
        slots, dest = args.collect
        dest.mkdir(parents=True)
        for name in ("cases", "manifest", "targets", "freeze"):
            shutil.copyfile(TRIAL / (name + ".json"), dest / (name + ".json"))
        return collect(slots, dest)
    if (args.fetch or args.prepare or args.trust_code) and args.sources is None:
        p.error("Provide --sources DIRECTORY")
    if args.prepare and args.trust_code:
        p.error("Prepare does not execute code")
    if args.fetch:
        download(args.sources)
    if args.prepare:
        return prepare(args.sources, args.prepare)
    results = audit(args.sources, trusted=args.trust_code)
    cases, targets, _ = inputs()
    summary = summarize(cases, targets, results)
    if args.case:
        show_case(args.case, cases[args.case], targets[args.case], results[args.case])
    elif args.json:
        print(json.dumps(dict(summary=summary, cases=results), indent=2))
    else:
        print("56 reviews, 336 calls. First, witness, regression, intended and alerts count cases.")
        for group, stats in summary.items():
            print(group, stats["cases"])
            for arm in ARMS:
                print(" ", arm, " ".join(f"{k}={v}" for k,v in stats[arm].items()))


if __name__ == "__main__":
    main()
