"""Freeze checks, blind slot creation and original submission collection."""
import json
from pathlib import Path
import shutil
from types import SimpleNamespace

from panel import BUDGET, Review, digest, dump, events, read, require, validate
from replay import fetch
from verification import verify_impact

HERE = Path(__file__).resolve().parent
TRIAL = HERE / "trial"
REPEATS = ("a", "b")
RELATIONS = {"propagated":"matched_changed", "absorbed":"matched_same", "other":"other_input"}


def save(path, data):
    with path.open("x", encoding="utf-8") as output:
        print(json.dumps(data, ensure_ascii=False, separators=(",", ":")), file=output)


def inputs(trial=TRIAL):
    keys = ("cases", "targets", "manifest", "packets", "reports")
    data = {k:read(trial / (k + ".json")) for k in keys}
    require(read(trial / "freeze.json") == {k:digest(v) for k,v in data.items()}, "Input drift")
    cases = data["cases"]
    require(len(cases) == 24 and all(v.keys() == cases.keys() for v in data.values()), "Missing cases")
    for name, meta in cases.items():
        identity = {s:digest(files) for s,files in data["manifest"][name].items()}
        require(identity.keys() == {"before", "after"} and
                digest(["v0.18", meta["intent"], identity]) == meta["pin"], "Source pin mismatch")
        target, packet, report = (data[k][name] for k in ("targets", "packets", "reports"))
        verify_impact(SimpleNamespace(**job(meta)), packet, report)
        trace, = report["rows"]
        caller, = report["downstream"]["rows"]
        require(len(packet["rows"]) == 1 and dump(report["target"]) == dump(target["target"])
                and dump(caller["call"]) == dump(target["entry"])
                and trace["relation"] == RELATIONS[target["expected"]]
                and (target["expected"] == "propagated" or caller["comparison"] == "same"),
                "Reference result mismatch")
    return data


def job(meta):
    return dict(intent=meta["intent"], pin=meta["pin"])


def source(folder, meta):
    r = Review(folder / "before", folder / "after", meta["intent"])
    require(r.pin == meta["pin"], "Snapshot mismatch")
    return r


def download(data, dest):
    upstream = {n:f for n,f in data["manifest"].items() if data["cases"][n]["repo"]}
    fetch(dest, dict(revisions=data["cases"], manifest=upstream))
    for name, meta in data["cases"].items():
        if name not in upstream:
            origin = HERE.parent / meta["version"] / "fixtures" / meta["origin"]
            for side in ("before", "after"):
                shutil.copytree(origin / side, dest / name / side, ignore=shutil.ignore_patterns("__pycache__"))
        source(dest / name, meta)


def prepare(data, directory, dest):
    dest.mkdir(parents=True)
    for name, meta in data["cases"].items():
        source(directory / name, meta)
        for arm in REPEATS:
            slot = dest / (name + "-" + arm)
            for side, files in data["manifest"][name].items():
                for rel in files:
                    path = slot / side / rel
                    path.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(directory / name / side / rel, path)
            save(slot / "assignment.json", job(meta))


def collect(data, slots, dest):
    records = {}
    for name, meta in data["cases"].items():
        pair = records[name] = {}
        for arm in REPEATS:
            slot = slots / (name + "-" + arm)
            require(read(slot / "assignment.json") == job(meta), "Unexpected assignment")
            review = source(slot, meta)
            history = events(slot)
            if not (slot / "answer.json").exists():
                pair[arm] = dict(events=history, answer=None)
                continue
            entry = pair[arm] = dict(events=history, **read(slot / "answer.json"))
            require(entry["job"] == digest(job(meta)) and entry["history"] == digest(history),
                    "Assignment or history mismatch")
            runs = [e["result"] for e in history if "result" in e]
            cites = validate(entry["answer"], runs, review)
            require(entry["evidence_hash"] == digest(cites), "Source evidence changed")
    dest.mkdir(parents=True)
    for name, pair in records.items():
        save(dest / (name + ".json"), pair)
    save(dest / "submissions.json", {n:digest(v) for n,v in records.items()})


def reviews(data, directory):
    seal = read(directory / "submissions.json")
    require(seal.keys() == data["cases"].keys(), "Missing submissions")
    records = {}
    for name, fingerprint in seal.items():
        pair = records[name] = read(directory / (name + ".json"), limit=8*1024*1024)
        require(digest(pair) == fingerprint and pair.keys() == set(REPEATS), "Changed review")
    return records
