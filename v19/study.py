"""Audit a frozen pair of agent investigations per historical change."""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import digest, dump, require, Tree
from investigate import classify, observe, read
from replay import case_report, fetch

TRIAL = Path(__file__).resolve().parent / "trial"
PASSES = ("a", "b")
INPUTS = ("manifest", "revisions", "targets", "reference")


def interval(n, total):
    """Descriptive two-sided Wilson interval as percentages."""
    require(0 <= n <= total and total > 0, "Bad denominator")
    z = 1.959963984540054
    p = n / total
    d = 1 + z*z/total
    center = (p + z*z/(2*total)) / d
    radius = z * math.sqrt(p*(1-p)/total + z*z/(4*total**2)) / d
    return {"count": n, "total": total, "percent": round(p*100, 1),
            "wilson95": [round(100*max(0, center-radius), 1), round(100*min(1, center+radius), 1)]}


def load_inputs():
    data = {k: read(TRIAL / (k + ".json")) for k in (*INPUTS, "freeze")}
    pins = data["freeze"]
    cases = set(data["revisions"])
    require(len(cases) == 20 and set(pins) == cases | set(INPUTS), "Wrong case set")
    require(sum(bool(m["fix"]) for m in data["revisions"].values()) == 10, "Wrong balance")
    for k in INPUTS:
        require(set(data[k]) == cases and digest(data[k]) == pins[k], f"Input drift: {k}")
    for name, meta in data["revisions"].items():
        files = data["manifest"][name]
        states = data["reference"][name]
        sides = {"before", "after"} | ({"fix"} if meta["fix"] else set())
        require(set(files) == set(states) == sides, f"Missing reference: {name}")
        identity = {s:digest(files[s]) for s in ("before", "after")}
        require(pins[name] == digest(["v0.18", meta["intent"], identity]), "Assignment drift")
        changed = classify(states["before"], states["after"])
        require(changed.startswith("changed"), "No reference effect")
        if meta["fix"]:
            require(changed == "changed" and dump(states["before"]) == dump(states["fix"]),
                    "No reference restoration")
    return data


def verify_trace(trace, plan):
    require(trace and trace[0]["action"] == "brief", "No initial brief")
    counts = Counter(entry["action"] for entry in trace)
    require(set(counts) <= {"brief", "show", "search", "check", "submit"}, "Invalid command")
    require(counts["submit"] == 1 and trace[-1]["action"] == "submit", "Missing final submission")
    require(trace[-1]["plan_hash"] == digest(plan), "Submission mismatch")
    require(not plan["probes"] or trace[-1]["trusted"] is True, "Probes not executed")
    return counts


def submissions(data, folder=TRIAL):
    seals = read(folder / "submissions.json")
    for key in ("plans", "traces"):
        rows = data[key] = read(folder / (key + ".json"))
        require(digest(rows) == seals[key], f"Submission drift: {key}")
        require(set(rows) == set(data["revisions"]) and all(set(r) == set(PASSES)
                for r in rows.values()), "Incomplete pairing")
    for name, pair in data["plans"].items():
        for arm, plan in pair.items():
            require(plan["pin"] == data["freeze"][name], "Wrong assignment")
            verify_trace(data["traces"][name][arm], plan)


def score_one(regression, plan, rows, judgment):
    """Check the coordinator's target matches against measured behavior."""
    numbers = judgment["matching_probes"]
    claim = judgment["claim_matches"]
    require(type(claim) is bool and judgment["reason"].strip(), "Missing reasoning")
    require(isinstance(numbers, list) and all(type(i) is int and 1 <= i <= len(rows)
            for i in numbers) and len(numbers) == len(set(numbers)), "Invalid probe index")
    for i in numbers:
        row = rows[i-1]
        state = classify(row["before"], row["after"])
        require(state.startswith("changed"), "No measured effect")
        if regression:
            require(state == "changed" and dump(row["before"]) == dump(row["fix"])
                    and row["restored"] is True, "No recovered return")
    assessment = plan["assessment"]
    require(assessment in ("concern", "intended", "uncertain"), "Invalid assessment")
    expected = "concern" if regression else "intended"
    return dict(assessment=assessment, witness=bool(numbers), claim_matches=claim,
                verified=assessment == expected and claim and bool(numbers))


def summarize(cases):
    def metric(items, predicate):
        return interval(sum(bool(predicate(r)) for r in items), len(items))

    all_pairs = list(cases.values())
    regressions = [r for r in all_pairs if r["regression"]]
    controls = [r for r in all_pairs if not r["regression"]]
    summary = {}
    for arm in PASSES:
        summary[arm] = {
            "recovered": metric(regressions, lambda r: r[arm]["verified"]),
            "target_witness": metric(regressions, lambda r: r[arm]["witness"]),
            "concerns_on_regressions": metric(regressions, lambda r: r[arm]["assessment"] == "concern"),
            "control_alerts": metric(controls, lambda r: r[arm]["assessment"] == "concern"),
            "intended": metric(controls, lambda r: r[arm]["assessment"] == "intended"),
            "verified_intended": metric(controls, lambda r: r[arm]["verified"]),
            "uncertain_controls": metric(controls, lambda r: r[arm]["assessment"] == "uncertain"),
            "uncertain_regressions": metric(regressions, lambda r: r[arm]["assessment"] == "uncertain"),
        }
    summary["paired"] = {
        "assessment_agreement": metric(all_pairs, lambda r: r["a"]["assessment"] == r["b"]["assessment"]),
        "verified_agreement": metric(all_pairs, lambda r: r["a"]["verified"] == r["b"]["verified"]),
    }
    for label, combine in (("both", all), ("either", any)):
        summary["paired"][label + "_recovered"] = metric(
            regressions, lambda r: combine(r[a]["verified"] for a in PASSES))
        summary["paired"][label + "_alerted"] = metric(
            controls, lambda r: combine(r[a]["assessment"] == "concern" for a in PASSES))
    return summary


def check_sources(data, directory, trusted):
    for name, files in data["manifest"].items():
        for side, expected in files.items():
            root = directory / name / side
            require(Tree(root).hashes == expected, f"Source drift: {name}/{side}")
            if trusted:
                obs = observe(root, data["targets"][name]["probe"])
                require(dump(obs) == dump(data["reference"][name][side]), f"Reference drift: {name}")


def augmented(data):
    # Only for fetching. The two post hoc checks never enter the primary panels.
    import copy
    result = copy.deepcopy(data)
    later = read(TRIAL / "followup.json")
    require(digest(later) == read(TRIAL / "records.json")["followup"], "Follow-up drift")
    for name, record in later.items():
        result["manifest"][name]["fix"] = record["manifest"]
        result["revisions"][name]["fix"] = record["revision"]
    return result


def check_later(data, directory, trusted):
    for name, later in data["followup"].items():
        require(not data["revisions"][name]["fix"], "Expected a control")
        probes = {"target": data["targets"][name]["probe"],
                  **{a: data["plans"][name][a]["probes"][0] for a in PASSES}}
        values = later["observations"]
        require(dump(values["target"]) == dump(data["reference"][name]["after"]),
                "Follow-up did not preserve intended behavior")
        if directory:
            root = directory / name / "fix"
            require(Tree(root).hashes == later["manifest"], "Follow-up source drift")
            if trusted:
                for key, probe in probes.items():
                    require(dump(observe(root, probe)) == dump(values[key]), "Follow-up changed")


def replay(directory=None, trusted=False):
    require(not trusted or directory is not None, "Live replay requires sources")
    data = load_inputs()
    submissions(data)
    seals = read(TRIAL / "records.json")
    for key in ("judgments", "observations-a", "observations-b", "followup"):
        data[key] = read(TRIAL / (key + ".json"))
        require(digest(data[key]) == seals[key], f"Measurement drift: {key}")
        if key != "followup":
            require(set(data[key]) == set(data["revisions"]), "Incomplete records")
    if directory:
        check_sources(data, directory, trusted)
    check_later(data, directory, trusted)
    cases, tools, totals = {}, Counter(), Counter()
    for name, meta in data["revisions"].items():
        regression = bool(meta["fix"])
        cases[name] = {"regression": regression}
        require(set(data["judgments"][name]) == set(PASSES), "Missing judgment")
        for arm in PASSES:
            plan = data["plans"][name][arm]
            report = data["observations-" + arm][name]
            snapshot = dict(data, plans={name:plan}, observations={name:report})
            stats = case_report(snapshot, name, directory, trusted)
            tools.update(verify_trace(data["traces"][name][arm], plan))
            totals.update({k:stats[k] for k in ("probes", "differences", "unchanged", "unknown",
                                                 "citations", "outside_diff")})
            totals["reviews_outside_diff"] += int(stats["outside_diff"] > 0)
            cases[name][arm] = score_one(regression, plan, report["observations"],
                                         data["judgments"][name][arm])
    return dict(mode="live" if trusted else ("sources" if directory else "recorded"),
                summary=summarize(cases), totals=totals, tools=tools, cases=cases,
                releaseAuthorized=False)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    opt = p.add_mutually_exclusive_group()
    opt.add_argument("--fetch", type=Path, help="download the pinned sources into an empty directory")
    opt.add_argument("--sources", type=Path, help="verify local snapshots and citations")
    p.add_argument("--trust-code", action="store_true", help="rerun trusted calls on pinned sources")
    p.add_argument("--json", action="store_true", help="include intervals and individual decisions")
    a = p.parse_args()
    if a.trust_code and not a.sources:
        p.error("--trust-code requires --sources")
    if a.fetch:
        fetch(a.fetch, augmented(load_inputs()))
        print("Downloaded verified source files. No project code executed.")
        return
    r = replay(a.sources, a.trust_code)
    if a.json:
        print(json.dumps(r, indent=2))
        return
    print("Guarantee Lab v0.19  |  20 paired reviews  | ", r["mode"])
    print("Case        Historical target    A             B")
    for name, pair in r["cases"].items():
        cells = [pair[k]["assessment"] + (" *" if pair[k]["verified"] else "") for k in PASSES]
        target = "regression" if pair["regression"] else "intended"
        print(f"{name:12}{target:21}{cells[0]:14}{cells[1]}")
    print("* Matched target with a verified input and claim")
    for arm in PASSES:
        metrics = r["summary"][arm]
        print(f"Pass {arm.upper()} recovered {metrics['recovered']['count']}/10 regressions "
              f"and alerted on {metrics['control_alerts']['count']}/10 intentional changes.")
    print("An alert on a control may concern a separate effect. No release decision.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        sys.exit(str(error)[:400])
