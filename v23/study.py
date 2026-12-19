"""Audit the paired downstream study from records, sources or trusted live replay."""
import argparse
import json
from pathlib import Path
import shutil
from types import SimpleNamespace

from panel import Review, brief, digest, dump, require, read, validate, _verify
from effects import measure
from impact import impact, impact_request, plan_impact, _relation
from replay import fetch

HERE = Path(__file__).resolve().parent
TRIAL = HERE / "trial"
ARMS = ("base", "tools")


def save(path, data):
    with path.open("x", encoding="utf-8") as output:
        print(json.dumps(data, ensure_ascii=False, indent=2), file=output)


def _check_reference(target, row, trace):
    """This panel requires a reproducible, known route on both sides."""
    require(row["comparison"] in ("changed", "changed_from_exception", "same"),
            "Unobserved downstream result")
    for side in ("before", "after"):
        path = trace[side]
        hits, matches = path["hits"], path["matched"]
        require(type(hits) is type(matches) is int and 0 <= matches <= hits, "Invalid entry counts")
        expected = "matched" if matches else "other_input" if hits else "not_reached"
        require(path["status"] == expected, "Unknown or inconsistent target reach")
        require(2 <= len(path["frames"]) <= 12 if hits else path["frames"] == [],
                "Inconsistent stack")
    key = (trace["relation"], row["comparison"] != "same")
    references = {("matched_changed", True): "propagated", ("matched_same", False): "absorbed",
                  ("not_reached", True): "independent", ("not_reached", False): "bypassed",
                  ("other_input", True): "other", ("other_input", False): "other"}
    require(key in references and references[key] == target["expected"],
            "Trace or caller output inconsistent with reference")


def inputs(trial=TRIAL):
    keys = ("cases", "targets", "manifest", "packets", "reports")
    data = {k:read(trial / (k + ".json")) for k in keys}
    require(read(trial / "freeze.json") == {k:digest(d) for k,d in data.items()}, "Input drift")
    cases = data["cases"]
    require(len(cases) == 24 and all(v.keys() == cases.keys() for v in data.values()), "Missing cases")
    for n,c in cases.items():
        trees = data["manifest"][n]
        require(trees.keys() == {"before", "after"}, "Unexpected revisions")
        identity = {k:digest(v) for k,v in trees.items()}
        require(c["pin"] == digest(["v0.18", c["intent"], identity]), "Wrong source pin")
        review = SimpleNamespace(intent=c["intent"], pin=c["pin"])
        packet, report, target = (data[k][n] for k in ("packets", "reports", "targets"))
        _verify(review, packet)
        _verify(review, report["downstream"])
        require(len(packet["rows"]) == 1 and packet["required"] == [1] and
                dump(packet["rows"][0]["call"]) == dump(target["target"]) == dump(report["target"])
                and report["probe"] == 1 and report["measurement"] == packet["measurement"]
                and report["pin"] == review.pin and report["status"] == "measured"
                and report["releaseAuthorized"] is False, "Mismatched target")
        require(report["fingerprint"] == digest({k:v for k,v in report.items() if k != "fingerprint"}),
                "Impact record changed")
        row, = report["downstream"]["rows"]
        trace, = report["rows"]
        require(dump(row["call"]) == dump(target["entry"]) and trace["probe"] == 1, "Wrong caller")
        require(trace["relation"] == _relation(row["comparison"], trace["before"], trace["after"]),
                "Incorrect trace comparison")
        _check_reference(target, row, trace)
    return data


def job(data, name, arm):
    report = data["reports"][name]
    result = dict(arm=arm, packet=data["packets"][name], downstream=report["downstream"])
    if arm == "tools":
        result["trace"] = {s:{k:report["rows"][0][s][k] for k in ("hits", "matched", "frames")}
                           for s in ("before", "after")}
    return result


def source(folder, data, name):
    case = data["cases"][name]
    review = Review(folder / "before", folder / "after", case["intent"])
    require(review.pin == case["pin"], f"Source drift for {name}")
    return review


def prepare(data, directory, dest):
    dest.mkdir(parents=True)
    for name in data["cases"]:
        source(directory / name, data, name)
        for arm in ARMS:
            slot = dest / (name + "-" + arm)
            for side, files in data["manifest"][name].items():
                for rel in files:
                    path = slot / side / rel
                    path.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(directory / name / side / rel, path)
            save(slot / "assignment.json", job(data, name, arm))


def download(data, dest):
    upstream = {n:f for n,f in data["manifest"].items() if data["cases"][n]["repo"]}
    fetch(dest, dict(revisions=data["cases"], manifest=upstream))
    for n,c in data["cases"].items():
        if n not in upstream:
            root = HERE if c["group"] == "fresh" else HERE.parent / "v22"
            origin = root / "fixtures" / c["origin"]
            source(origin, data, n)
            shutil.copytree(origin, dest / n)


def check_entry(assignment, entry, review=None):
    if entry is None:
        return
    require(entry["job"] == digest(assignment), "Assignment mismatch")
    events = entry["events"]
    require(events and events[0]["action"] == "brief" and events[-1]["action"] == "submit",
            "Missing inspection or submission")
    require(all(e["action"] in ("brief", "diff", "callers", "search", "show") for e in events[:-1]),
            "Invalid action")
    evidence = validate(entry["answer"], review)
    if review:
        expected = digest(brief(review, assignment))
        require(all(e["digest"] == expected for e in events if e["action"] == "brief"), "Different brief")
        require(digest(evidence) == entry["evidence_hash"], "Evidence mismatch")


def collect(data, slots, dest):
    records = {}
    for name in data["cases"]:
        pair = records[name] = {}
        for arm in ARMS:
            slot = slots / (name + "-" + arm)
            assignment = job(data, name, arm)
            require(dump(read(slot / "assignment.json")) == dump(assignment), "Unexpected assignment")
            r = source(slot, data, name)
            if not (slot / "answer.json").exists():
                pair[arm] = None
                print("Missing", name, arm)
                continue
            events = [json.loads(line) for line in (slot / "events.jsonl").read_text().splitlines()]
            pair[arm] = dict(events=events, **read(slot / "answer.json"))
            check_entry(assignment, pair[arm], r)
    dest.mkdir(parents=True)
    for name, pair in records.items():
        save(dest / (name + ".json"), pair)
    save(dest / "submissions.json", {n:digest(v) for n,v in records.items()})


def reviews(data, directory):
    seal = read(directory / "submissions.json")
    require(seal.keys() == data["cases"].keys(), "Missing submissions")
    records = {}
    for name, fingerprint in seal.items():
        pair = records[name] = read(directory / (name + ".json"))
        require(digest(pair) == fingerprint and pair.keys() == set(ARMS), "Changed review")
    return records


def replay(data, name, folder, *, trusted=False):
    require(type(trusted) is bool, "Choose whether to run trusted code")
    r = source(folder, data, name)
    packet = data["packets"][name]
    target = data["targets"][name]
    plan = plan_impact(r, packet)
    paths = [p for p in plan["paths"] if all(target["entry"][k] == v for k,v in p["entry"].items())]
    require({p["side"] for p in paths} == {"before", "after"}, f"Caller path missing for {name}")
    for p in paths:
        for edge in p["edges"]:
            r.excerpt(edge["side"], edge["path"], edge["start"], edge["end"])
    for side in ("before", "after"):
        for frame in data["reports"][name]["rows"][0][side]["frames"]:
            r.excerpt(side, frame["path"], frame["line"], frame["line"])
    if trusted:
        actual = measure(r, dict(pin=r.pin, probes=[target["target"]]), trusted=True)
        require(dump(actual) == dump(packet), f"Target replay mismatch {name}")
        request = impact_request(r, actual, 1, [target["entry"]])
        report = impact(r, actual, request, trusted=True)
        require(dump(report) == dump(data["reports"][name]), f"Impact replay mismatch {name}")
    return r


def audit(data, records, directory=None, *, trusted=False):
    require(type(trusted) is bool and (directory is not None or not trusted), "Trust requires sources")
    result = {}
    for name, meta in data["cases"].items():
        r = replay(data, name, directory / name, trusted=trusted) if directory else None
        trace = data["reports"][name]["rows"][0]
        route = [frame["function"] for frame in trace["before"]["frames"]]
        expected = data["targets"][name]["expected"]
        pair = result[name] = dict(group=meta["group"], expected=expected, route=route)
        for arm in ARMS:
            entry = records[name][arm]
            check_entry(job(data, name, arm), entry, r)
            answer = entry["answer"] if entry else {}
            pair[arm] = dict(label=answer.get("label"), mechanism=answer.get("label") == expected,
                             path=answer.get("route") == route, citations=len(answer.get("evidence", [])))
    return result


def summarize(result):
    def paired(names, *fields):
        wins = {a:{n for n in names if all(result[n][a][k] for k in fields)} for a in ARMS}
        return dict(total=len(names), base=len(wins["base"]), tools=len(wins["tools"]),
                    base_only=sorted(wins["base"]-wins["tools"]),
                    tools_only=sorted(wins["tools"]-wins["base"]))

    summary = {}
    for group in ("fresh", "prior", "upstream", "all"):
        names = [n for n,d in result.items() if group == "all" or d["group"] == group]
        summary[group] = dict(mechanism=paired(names, "mechanism"), path=paired(names, "path"),
                              nonempty=paired([n for n in names if result[n]["route"]], "path"),
                              joint=paired(names, "mechanism", "path"))
    for arm in ARMS:
        summary[arm] = dict(missing=[n for n,d in result.items() if d[arm]["label"] is None],
                            citations=sum(d[arm]["citations"] for d in result.values()),
                            false_links=[n for n,d in result.items() if d["expected"] == "independent"
                                         and d[arm]["label"] == "propagated"])
    return summary


def show(data, records, name):
    report = data["reports"][name]
    row = report["rows"][0]
    print(name, data["cases"][name]["intent"])
    for label, packet in (("Target", data["packets"][name]), ("Caller", report["downstream"])):
        item = packet["rows"][0]
        print(label, dump(item["call"]))
        print(dump(item["before"]), "->", dump(item["after"]))
    print(row["relation"])
    for side in ("before", "after"):
        trace = row[side]
        print(side, trace["hits"], "target entries,", trace["matched"], "matches")
        for frame in trace["frames"]:
            print(" ", frame["function"], frame["path"], frame["line"])
    print("Reference", data["targets"][name]["expected"], data["targets"][name]["why"])
    for arm in ARMS:
        entry = records[name][arm]
        if entry:
            answer = entry["answer"]
            print(arm, answer["label"], answer["route"], answer["reason"])
        else:
            print(arm, "missing")


def main():
    data = inputs()
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path, help="Check source evidence and regenerate briefs")
    p.add_argument("--trust-code", action="store_true", help="Rerun trusted projects with tracing")
    p.add_argument("--reviews", type=Path, default=TRIAL / "reviews")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--case", choices=data["cases"].keys())
    mode.add_argument("--json", action="store_true")
    mode.add_argument("--fetch", type=Path)
    mode.add_argument("--prepare", type=Path)
    mode.add_argument("--collect", nargs=2, type=Path, metavar=("SLOTS", "DEST"))
    a = p.parse_args()
    if a.trust_code and (not a.sources or a.prepare or a.fetch or a.collect):
        p.error("Trust requires a replay with --sources")
    if a.fetch:
        return download(data, a.fetch)
    if a.prepare:
        if not a.sources:
            p.error("Provide --sources for preparation")
        return prepare(data, a.sources, a.prepare)
    if a.collect:
        return collect(data, *a.collect)
    records = reviews(data, a.reviews)
    result = audit(data, records, a.sources, trusted=a.trust_code)
    summary = summarize(result)
    if a.case:
        show(data, records, a.case)
    elif a.json:
        print(json.dumps(dict(summary=summary, cases=result), indent=2))
    else:
        for group in ("fresh", "prior", "upstream", "all"):
            for key, score in summary[group].items():
                print(group, key, f'base {score["base"]}/{score["total"]}',
                      f'tools {score["tools"]}/{score["total"]}',
                      "base only", score["base_only"], "tools only", score["tools_only"])
        for arm in ARMS:
            print(arm, dump(summary[arm]))


if __name__ == "__main__":
    main()
