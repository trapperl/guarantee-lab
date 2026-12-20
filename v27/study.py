"""Audit the recorded upgrade experiment or check one exact claim offline."""
import argparse
from collections import Counter
from datetime import datetime
from itertools import pairwise
import json
from pathlib import Path

from . import assertions, memory
from .capture import context, plan, read
from .snapshots import HERE, PROJECTS, VERSIONS


def require(condition, message):
    if not condition:
        raise ValueError(message)


def predictions():
    labels = set(read(HERE / "inputs.json"))
    reviews, challenges = {}, {}
    for project, names in PROJECTS.items():
        records = read(HERE / "predictions" / (project + ".json"))
        require(set(records) == set(names), f"Missing prediction in {project}")
        for name, record in records.items():
            proposed = record["changed"]
            require(len(proposed) == len(set(proposed)) and set(proposed) <= labels
                    and record["reason"].strip(), f"Invalid prediction for {name}")
            for label in sorted(labels):
                reviews[name + "/" + label] = "changed" if label in proposed else "same"
        for label in records[names[0]]["changed"]:
            challenges[names[1] + "/" + label] = "changed"
    return reviews, challenges


def outcome(record, key):
    return memory.stable(record["cases"][key]["plain"])


def validate_route(entry, item, version):
    if memory.route(entry) not in ("matched", "other_input"):
        return
    frames = entry["traced"][0]["trace"]["frames"]
    path = "wcwidth/_wcswidth.py" if version == "0.9.6" else "wcwidth/wcwidth.py"
    require(frames[0]["path"] == "render.py" and frames[0]["function"] == item["call"]["function"]
            and frames[-1]["path"] == path and frames[-1]["function"] == "wcswidth"
            and any(frame["path"].startswith(item["project"] + "/") for frame in frames[1:-1]),
            "Trace does not connect the expected consumer and dependency")


def audit(folder):
    cases = plan()
    records = {v: read(folder / (v + ".json")) for v in VERSIONS}
    original = records[VERSIONS[0]]
    require(memory.canonical(original["plan"]) == memory.canonical(cases), "Baseline scope drift")
    fingerprint = memory.digest(original)
    times = []
    for version, record in records.items():
        times.extend(datetime.fromisoformat(record[key]) for key in ("started", "completed"))
        require(record["context"] == context(version), f"{version} inputs or workers differ")
        require(record["python"] == original["python"], "Python version changed")
        upgrade = version != VERSIONS[0]
        if upgrade:
            require(record["baseline"] == fingerprint, "Wrong baseline")
        memory.changes(cases, original, record)
        for key, item in cases.items():
            entry = record["cases"][key]
            fields = {"plain"}
            if "target" in item:
                fields.add("traced")
                validate_route(entry, item, version)
                if upgrade:
                    fields.add("assertion")
                    test = entry["assertion"]
                    verdict = assertions.evaluate(outcome(original, key), test["actual"])
                    require(verdict == test["verdict"], f"Wrong assertion verdict for {key}")
            require(set(entry) == fields, f"Unexpected measurements for {key}")
            for field in fields - {"assertion"}:
                require(isinstance(entry[field], list) and len(entry[field]) == 2,
                        f"Missing {field} repetition for {key}")
            # These particular probes should all return a value. A repeatable
            # exception in a delayed import needs explicit setup review.
            value = outcome(record, key)
            if value is not None:
                expected_type = (type(item["expected"]["value"]) if "expected" in item
                                 else int if item["project"] == "direct" else str)
                require(value["kind"] == "return" and type(value["value"]) is expected_type,
                        f"Review unexpected result before scoring {version} {key}")
    require(all(a <= b for a, b in pairwise(times)), "Invalid recording order")
    return records


def link(before, after, key):
    a, b = (memory.route(run["cases"][key]) for run in (before, after))
    return a if a == b else "mixed"


def claims(before, after, forecasts):
    groups = {"changed": {}, "same": {}}
    for name, predicted in forecasts.items():
        status = memory.verify_claim(outcome(before, name), outcome(after, name), predicted)
        groups[predicted].setdefault(status, []).append(name)
    return {label: {result: sorted(keys) for result, keys in group.items()}
            for label, group in groups.items() if group}


def summarize(records):
    original, latest = records[VERSIONS[0]], records[VERSIONS[-1]]
    cases = original["plan"]
    reviews, challenges = predictions()
    readers = [key for key, item in cases.items() if "target" in item]
    require(set(reviews) == set(readers), "Prediction coverage mismatch")
    out = dict(versions={}, forecasts=claims(original, latest, reviews),
               constructed=claims(original, latest, challenges))
    for version, record in records.items():
        history, paths, exceptions = Counter(), Counter(), {}
        for key, item in cases.items():
            if "expected" in item:
                actual = outcome(record, key)
                status = memory.compare(item["expected"], actual)
                history[status] += 1
                if status != "same":
                    exceptions[key] = dict(expected=item["expected"], actual=actual, status=status)
            if "target" in item:
                paths[memory.route(record["cases"][key])] += 1
        row = dict(digest=memory.digest(record), historical=history, routes=paths,
                   historical_exceptions=exceptions,
                   repeatable=sum(outcome(record, key) is not None for key in cases))
        out["versions"][version] = row
        if version == VERSIONS[0]:
            continue
        diff = memory.changes(cases, original, record)
        changed_widths = [k.split("/")[1] for k in diff
                          if k.startswith("width/") and diff[k] == "changed"]
        width_counts = Counter(v for k, v in diff.items() if k.startswith("width/"))
        linked, checks, disagreements = {}, Counter(), []
        for key in readers:
            check = record["cases"][key]["assertion"]["verdict"]
            checks[check] += 1
            if check != {"changed": "fail", "same": "pass", "unknown": "unknown"}[diff[key]]:
                disagreements.append(key)
            if diff[cases[key]["target"]] == "changed":
                route = link(original, record, key)
                linked.setdefault(route, Counter())[diff[key]] += 1
        changes = sorted(k for k in readers if diff[k] == "changed")
        row.update(widths=width_counts, changed_widths=sorted(changed_widths),
                   consumers=Counter(diff[k] for k in readers), changed_calls=changes,
                   changed_inputs=sorted({k.split("/")[1] for k in changes}),
                   changed_width_routes=linked, assertions=checks,
                   disagreements=sorted(disagreements))
    return out


def inspect(records, version, key, claim=None):
    original, newer = records[VERSIONS[0]], records[version]
    require(key in original["plan"], "Unknown case. Use --list to see the calls.")
    item = original["plan"][key]
    a, b = outcome(original, key), outcome(newer, key)
    report = dict(case=key, call=item["call"], baseline=VERSIONS[0], version=version,
                  before=a, after=b, observed=memory.compare(a, b))
    if claim:
        report["claim"] = claim
        report["verdict"] = memory.verify_claim(a, b, claim)
    if "target" in item:
        width = item["target"]
        report["width"] = [outcome(run, width) for run in (original, newer)]
        report["link"] = link(original, newer, key)
        report["traces"] = [run["cases"][key]["traced"][0].get("trace")
                            for run in (original, newer)]
    if "expected" in item:
        report.update(source=item["source"], expected=item["expected"],
                      agreement=memory.compare(item["expected"], b))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence", type=Path, default=HERE / "evidence")
    parser.add_argument("--version", choices=VERSIONS[1:], default=VERSIONS[-1])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--case")
    mode.add_argument("--list", action="store_true")
    mode.add_argument("--json", action="store_true")
    mode.add_argument("--check", action="store_true")
    parser.add_argument("--claim", choices=["changed", "same"])
    args = parser.parse_args()
    if args.claim and not args.case:
        parser.error("Specify --case with --claim")
    if args.list:
        print(*plan(), sep="\n")
        return
    records = audit(args.evidence)
    if args.case:
        print(json.dumps(inspect(records, args.version, args.case, args.claim), indent=2))
        return
    report = summarize(records)
    if args.json:
        print(json.dumps(report, sort_keys=True, indent=2))
        return
    if args.check:
        expected = read(HERE / "report.json")
        require(memory.canonical(report) == memory.canonical(expected), "Published results differ")
        print("Verified recorded evidence and published counts offline.")
    for version, row in report["versions"].items():
        print(version, "upstream examples", dict(row["historical"]))
        for key, diff in row["historical_exceptions"].items():
            print(" ", key, diff["status"], "expected", diff["expected"], "observed", diff["actual"])
        if "consumers" in row:
            print("  Widths", dict(row["widths"]), "Consumer calls", dict(row["consumers"]))
            print("  Changed inputs", ", ".join(row["changed_inputs"]) or "none")
            print("  Plain assertions", dict(row["assertions"]), "Disagreements", row["disagreements"])
    for name in ("forecasts", "constructed"):
        for prediction, counts in report[name].items():
            print(name, prediction, {k: len(v) for k, v in counts.items()})


if __name__ == "__main__":
    main()
