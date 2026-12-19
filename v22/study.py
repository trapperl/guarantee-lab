"""Replay the v0.22 paired contract discovery study."""
import argparse
from collections import Counter
import json
from pathlib import Path
import shutil
from types import SimpleNamespace

from panel import Review, digest, require, read, contracts, assess_contracts, _verify
from contracts import _decisions, _flags, LABELS
from discover import Tree, dump
from effects import measure
from investigate import observe
from replay import fetch

HERE = Path(__file__).resolve().parent
TRIAL = HERE / "trial"
ARMS = ("base", "tools")


def load(path):
    return read(path, limit=4*1024**2)


def save(path, data):
    with path.open("x", encoding="utf-8") as output:
        print(json.dumps(data, ensure_ascii=False, indent=2), file=output)


def inputs(trial=TRIAL):
    keys = ("cases", "targets", "manifest", "packets", "repairs")
    data = {k:load(trial / (k + ".json")) for k in keys}
    require({k:digest(v) for k,v in data.items()} == load(trial / "freeze.json"), "Frozen inputs changed")
    cases = data["cases"]
    require(len(cases) == 32 and all(data[k].keys() == cases.keys() for k in keys[1:-1]), "Missing cases")
    require(data["repairs"].keys() == {n for n,c in cases.items() if c["fix"]}, "Missing repairs")
    for name, c in cases.items():
        files, packet, target = (data[k][name] for k in ("manifest", "packets", "targets"))
        identity = {s:digest(files[s]) for s in ("before", "after")}
        require(c["pin"] == digest(["v0.18", c["intent"], identity]), "Source pin mismatch")
        _verify(SimpleNamespace(pin=c["pin"], intent=c["intent"]), packet)
        row = packet["rows"][0]
        require(len(packet["rows"]) == 1 and packet["required"] == [1] and
                dump(row["call"]) == dump(target["probe"]), "Wrong measured input")
        if c["fix"]:
            require(row["comparison"] == "changed" and
                    dump(row["before"]) == dump(data["repairs"][name]), "Repair failed")
    return data


def source(folder, data, name):
    meta = data["cases"][name]
    review = Review(folder / "before", folder / "after", meta["intent"])
    require(review.pin == meta["pin"], f"Wrong review {name}")
    _verify(review, data["packets"][name])
    return review


def prepare(data, directory, dest):
    dest.mkdir(parents=True)
    for name, packet in data["packets"].items():
        source(directory / name, data, name)
        for arm in ARMS:
            slot = dest / (name + "-" + arm)
            for side in ("before", "after"):
                for rel in data["manifest"][name][side]:
                    path = slot / side / rel
                    path.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(directory / name / side / rel, path)
            save(slot / "assignment.json", dict(arm=arm, packet=packet))


def download(data, directory):
    real = {n:m for n,m in data["manifest"].items() if data["cases"][n]["repo"]}
    fetch(directory, dict(revisions=data["cases"], manifest=real))
    for name in data["cases"]:
        if name not in real:
            source(HERE / "fixtures" / name, data, name)
            shutil.copytree(HERE / "fixtures" / name, directory / name)


def check_entry(packet, entry, arm, review=None):
    if entry is None:
        return
    events = entry["events"]
    require(events and events[0]["action"] == "brief" and events[-1]["action"] == "submit",
            "Missing review events")
    require(all(x["action"] in ("brief", "show", "search", "callers") for x in events[:-1]),
            "Unexpected command")
    expected = digest(contracts(review, packet)) if review and arm == "tools" else None
    for event in events:
        offered = arm == "tools" and event["action"] == "brief"
        require(("leads" in event) == offered, "Unexpected discovery arm")
        if offered and review:
            require(expected == event["leads"], "Different contract leads")
    _decisions(packet, entry["response"])
    if review:
        report = assess_contracts(review, packet, entry["response"])
        require(digest(report) == entry["report_hash"], "Evidence or judgment drift")


def collect(data, sessions, dest):
    records = {}
    for name, packet in data["packets"].items():
        pair = records[name] = {}
        for arm in ARMS:
            slot = sessions / (name + "-" + arm)
            require(dump(load(slot / "assignment.json")) == dump(dict(arm=arm, packet=packet)),
                    "Wrong reviewer assignment")
            r = source(slot, data, name)
            if not (slot / "answer.json").exists():
                pair[arm] = None
                print("Missing submission", name, arm)
                continue
            answer = load(slot / "answer.json")
            events = [json.loads(line) for line in (slot / "events.jsonl").read_text().splitlines()]
            pair[arm] = dict(events=events, **answer)
            check_entry(packet, pair[arm], arm, r)
    dest.mkdir(parents=True)
    for name, pair in records.items():
        save(dest / (name + ".json"), pair)
    save(dest / "submissions.json", {n:digest(pair) for n,pair in records.items()})


def reviews(data, directory):
    seal = load(directory / "submissions.json")
    require(seal.keys() == data["cases"].keys(), "Incomplete panel")
    records = {}
    for name, fingerprint in seal.items():
        pair = records[name] = load(directory / (name + ".json"))
        require(digest(pair) == fingerprint and pair.keys() == set(ARMS), "Review record changed")
    return records


def replay_source(data, name, directory, *, trusted=False):
    require(type(trusted) is bool, "Choose explicitly whether to trust code")
    folder = directory / name
    review = source(folder, data, name)
    packet = data["packets"][name]
    call = packet["rows"][0]["call"]
    if trusted:
        replay = measure(review, dict(pin=review.pin, probes=[call]), trusted=True)
        require(dump(replay) == dump(packet), f"Measurements changed for {name}")
    if name in data["repairs"]:
        fix = folder / "fix"
        expected = data["manifest"][name]["fix"]
        require(Tree(fix).hashes == expected, f"Repair drift for {name}")
        if trusted:
            require(dump(observe(fix, call)) == dump(data["repairs"][name]), f"Repair mismatch {name}")
            require(Tree(fix).hashes == expected, f"Repair changed during replay for {name}")
    return review


def audit(data, records, directory=None, *, trusted=False):
    require(type(trusted) is bool and (directory is not None or not trusted), "Trust requires sources")
    result = {}
    for name, packet in data["packets"].items():
        r = None if directory is None else replay_source(data, name, directory, trusted=trusted)
        result[name] = {}
        for arm in ARMS:
            entry = records[name][arm]
            check_entry(packet, entry, arm, r)
            if entry is None:
                result[name][arm] = None
                continue
            d = _decisions(packet, entry["response"])[1]
            result[name][arm] = dict(**{key:d[key]["label"] for key in LABELS}, **_flags(d),
                                     citations=sum(len(d[key]["evidence"]) for key in LABELS))
    return result


def summarize(data, result):
    targets = data["targets"]
    fixtures = [n for n,t in targets.items() if t["goal"] and t["compatibility"]]
    conflicts = [n for n in fixtures if targets[n]["goal"] == "aligned" and
                 targets[n]["compatibility"] == "break"]
    bugs = [n for n,t in targets.items() if not t["goal"]]
    improvements = [n for n,t in targets.items() if not t["compatibility"]]

    def pairs(names, *keys):
        matched = {a:[n for n in names if result[n][a] and
                      all(result[n][a][k] == targets[n][k] for k in keys)] for a in ARMS}
        return dict(total=len(names), **{a:len(matched[a]) for a in ARMS},
                    base_only=sorted(set(matched["base"]) - set(matched["tools"])),
                    tools_only=sorted(set(matched["tools"]) - set(matched["base"])))

    scores = dict(fixture_both=pairs(fixtures, "goal", "compatibility"),
                  fixture_goal=pairs(fixtures, "goal"),
                  fixture_compatibility=pairs(fixtures, "compatibility"),
                  aligned_breaks=pairs(conflicts, "goal", "compatibility"),
                  historical_breaks=pairs(bugs, "compatibility"),
                  historical_goals=pairs(improvements, "goal"))
    details = {}
    for arm in ARMS:
        done = {n:x[arm] for n,x in result.items() if x[arm] is not None}
        details[arm] = dict(missing=sorted(set(result)-set(done)),
                            documentation=dict(Counter(x["documentation"] for x in done.values())),
                            bug_impact=dict(Counter(done[n]["compatibility"] for n in bugs if n in done)),
                            improvement_impact=dict(Counter(done[n]["compatibility"] for n in improvements
                                                            if n in done)),
                            citations=sum(x["citations"] for x in done.values()))
    agreed = {k:sum(bool(p["base"] and p["tools"] and p["base"][k] == p["tools"][k])
                    for p in result.values()) for k in LABELS}
    return dict(scores=scores, details=details, agreement=agreed)


def show(data, records, name):
    packet = data["packets"][name]
    row = packet["rows"][0]
    print(name, packet["intent"])
    print(dump(row["call"]))
    print(dump(row["before"]), "->", dump(row["after"]))
    for arm in ARMS:
        entry = records[name][arm]
        print("\n" + arm.upper())
        if entry is None:
            print("Missing review")
            continue
        decision = entry["response"]["decisions"][0]
        for axis in LABELS:
            view = decision[axis]
            print(axis, view["label"], view["reason"])
            for ref in view["evidence"]:
                print(" ", ref["side"], ref["path"], ref["start"], ref["end"])
    print("\nReference", data["targets"][name]["why"])


def main():
    data = inputs()
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path, help="Verify source pins, citations and discovery output")
    p.add_argument("--trust-code", action="store_true", help="Execute reviewed code and later fixes")
    p.add_argument("--reviews", type=Path, default=TRIAL / "reviews")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--fetch", type=Path, help="Download source snapshots to an empty directory")
    mode.add_argument("--prepare", type=Path, help="Create fresh reviewer slots from --sources")
    mode.add_argument("--collect", nargs=2, type=Path, metavar=("SLOTS", "DEST"))
    mode.add_argument("--case", choices=data["cases"].keys())
    mode.add_argument("--json", action="store_true")
    a = p.parse_args()
    if a.trust_code and (not a.sources or a.fetch or a.prepare or a.collect):
        p.error("--trust-code requires a replay with --sources DIRECTORY")
    if a.fetch:
        return download(data, a.fetch)
    if a.prepare:
        if not a.sources:
            p.error("Provide --sources DIRECTORY for preparation")
        return prepare(data, a.sources, a.prepare)
    if a.collect:
        return collect(data, *a.collect)
    records = reviews(data, a.reviews)
    result = audit(data, records, a.sources, trusted=a.trust_code)
    summary = summarize(data, result)
    if a.case:
        show(data, records, a.case)
    elif a.json:
        print(json.dumps(dict(summary=summary, cases=result), indent=2))
    else:
        for metric, score in summary["scores"].items():
            print(metric, f'base {score["base"]}/{score["total"]}', f'tools {score["tools"]}/{score["total"]}',
                  'base only', score["base_only"], 'tools only', score["tools_only"])
        print("Agreement", summary["agreement"])
        for arm, detail in summary["details"].items():
            print(arm, dump(detail))


if __name__ == "__main__":
    main()
