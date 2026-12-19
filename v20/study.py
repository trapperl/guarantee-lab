"""Replay the paired interpretation comparison, with optional live source checks."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import shutil
import sys
from types import SimpleNamespace

from panel import Review, digest, dump, evaluate, read, require, single
from effects import _decisions, _verify, measure
from replay import fetch

HERE = Path(__file__).resolve().parent
TRIAL = HERE / "trial"
ARMS = ("one", "each")


def inputs():
    frozen = read(TRIAL / "freeze.json")
    data = {}
    for key in ("manifest", "cases", "targets", "packets"):
        data[key] = read(TRIAL / (key + ".json"))
        require(digest(data[key]) == frozen[key], f"Drift in {key}")
    names = set(data["cases"])
    require(len(names) == 28 and all(set(item) == names for item in data.values()), "Missing cases")
    return data


def save(path, data):
    with path.open("x", encoding="utf-8") as f:
        print(json.dumps(data, ensure_ascii=False, indent=2), file=f)


def review_at(root, name, data):
    review = Review(root / "before", root / "after", data["cases"][name]["intent"])
    require({s:t.hashes for s,t in review.trees.items()} == data["manifest"][name], "Source drift")
    _verify(review, data["packets"][name])
    return review


def collect(sessions, dest):
    data = inputs()
    answers = {}
    for name, packet in data["packets"].items():
        pair = answers[name] = {}
        for arm in ARMS:
            slot = sessions / f"{name}-{arm}"
            job = read(slot / "assignment.json")
            require(job["arm"] == arm and dump(job["packet"]) == dump(packet), "Assignment drift")
            review = review_at(slot, name, data)
            answer = read(slot / "answer.json")
            result = evaluate(review, packet, arm, answer["response"])
            require(digest(result) == answer["report_hash"], "Submission drift")
            pair[arm] = answer
    dest.mkdir(parents=True, exist_ok=True)
    save(dest / "answers.json", answers)
    save(dest / "record.json", {"answers":digest(answers)})


def download(data, root):
    # The v0.18 downloader verifies each upstream file before saving.
    upstream = {name:case for name,case in data["cases"].items() if case["repo"]}
    fetch(root, {"manifest":{n:data["manifest"][n] for n in upstream}, "revisions":upstream})
    for name in data["cases"]:
        if name not in upstream:
            review_at(HERE / "fixtures" / name, name, data)
            shutil.copytree(HERE / "fixtures" / name, root / name)


def prepare(data, root, dest):
    dest.mkdir(parents=True, exist_ok=True)
    require(not any(dest.iterdir()), "Use empty session directory")
    for name, packet in data["packets"].items():
        review_at(root / name, name, data)
        for arm in ARMS:
            slot = dest / f"{name}-{arm}"
            for side, files in data["manifest"][name].items():
                for path in files:
                    out = slot / side / path
                    out.parent.mkdir(exist_ok=True, parents=True)
                    shutil.copyfile(root / name / side / path, out)
            save(slot / "assignment.json", dict(arm=arm, packet=packet))


def opinions(packet, pair):
    """Per arm, map only supported changed probe numbers to a reviewer verdict."""
    require(set(pair) == set(ARMS), "Missing review")
    whole = pair["one"]["response"]
    verdict = single(packet, whole)
    rows = _decisions(packet, pair["each"]["response"])
    return {"one":{i:verdict for i in whole["probes"]},
            "each":{i:r["verdict"] for i,r in rows.items()}}


def paired(rows):
    """Track both directions of change, including when the totals tie."""
    return dict(total=len(rows),
                one=sum(a for a,b in rows), each=sum(b for a,b in rows),
                each_only=sum(b and not a for a,b in rows), one_only=sum(a and not b for a,b in rows))


def scores(data, answers):
    groups, cases = defaultdict(list), {}
    fresh, totals = Counter(), Counter()
    for name, packet in data["packets"].items():
        votes = opinions(packet, answers[name])
        target = data["targets"][name]
        required = packet["required"]
        totals.update(r["comparison"] for r in packet["rows"])
        totals.update("each_" + v for v in votes["each"].values())
        totals["one_" + answers[name]["one"]["response"]["verdict"]] += 1
        detail = cases[name] = {"opinions": votes}

        def track(key, predicate):
            row = [predicate(votes[arm]) for arm in ARMS]
            groups[key].append(row)
            detail[key] = dict(zip(ARMS, row))

        def alert(v):
            return "regression" in v.values()

        if "expected" in target:
            expected = target["expected"]
            ids = target["probes"]
            require(set(ids) <= set(required), "Target must be a changed call")

            def hit(v):
                return any(v.get(i) == expected for i in ids)

            track("historical_" + expected, hit)
            if expected == "regression" and ids:
                track("reachable_regressions", hit)
            if expected == "intended":
                track("alerts_on_historical_controls", alert)
            if "additional_regression" in target:
                i = target["additional_regression"]
                require(i in required and i not in ids, "Invalid side effect")
                track("confirmed_side_effect", lambda v: v.get(i) == "regression")
                track("both_effects", lambda v: hit(v) and v.get(i) == "regression")
        else:
            labels = target["labels"]
            require(len(labels) == len(packet["rows"]) and
                    [i for i,k in enumerate(labels, 1) if k != "same"] == required, "Label drift")
            fresh["unchanged"] += labels.count("same")
            for i in required:
                fresh["changed"] += 1
                fresh["correct"] += votes["each"][i] == labels[i-1]
                fresh["unresolved"] += votes["each"][i] == "unresolved"
            if "regression" in labels:
                track("mixed_fixture_alert", alert)
                track("mixed_fixture_target", lambda v: any(
                    v.get(i) == "regression" and labels[i-1] == "regression" for i in required))
                track("all_fixture_labels", lambda v: all(v.get(i) == labels[i-1] for i in required))
            elif required:
                track("fresh_control_alert", alert)
            else:
                track("no_change", lambda v: not v)
    return dict(metrics={k:paired(rows) for k,rows in groups.items()}, totals=totals,
                fresh=fresh, cases=cases, releaseAuthorized=False)


def replay(root=None, trusted=False, records=TRIAL):
    require(root is not None or not trusted, "Live replay needs pinned sources")
    data = inputs()
    answers = read(records / "answers.json")
    require(digest(answers) == read(records / "record.json")["answers"], "Responses changed")
    require(set(answers) == set(data["cases"]), "Incomplete panel")
    for name, case in data["cases"].items():
        packet = data["packets"][name]
        identity = {s:digest(files) for s,files in data["manifest"][name].items()}
        bound = SimpleNamespace(intent=case["intent"], pin=digest(["v0.18", case["intent"], identity]))
        _verify(bound, packet)
        if root or case["group"] == "fixture":
            folder = (root or HERE / "fixtures") / name
            review = review_at(folder, name, data)
            for arm in ARMS:
                answer = answers[name][arm]
                report = evaluate(review, packet, arm, answer["response"])
                require(digest(report) == answer["report_hash"], f"Citation drift: {name}")
            if trusted:
                req = dict(pin=review.pin, probes=[r["call"] for r in packet["rows"]])
                require(dump(measure(review, req, trusted=True)) == dump(packet), f"Replay drift: {name}")
    return scores(data, answers)


def show_case(name, records):
    """Show both answers next to the exact inputs and outcomes after the audit."""
    packet = inputs()["packets"][name]
    pair = read(records / "answers.json")[name]
    one = pair["one"]["response"]
    each = _decisions(packet, pair["each"]["response"])

    def cite(answer):
        return ", ".join(f"{ref['side']}/{ref['path']}#{ref['start']}-{ref['end']}"
                         for ref in answer["evidence"])

    print(f"{name}  |  {packet['intent']}")
    print(f"Overall verdict  {one['verdict']}  {one['probes']}")
    print(one["reason"])
    print(cite(one))
    for row in packet["rows"]:
        i, call = row["probe"], row["call"]
        print(f"\n{i}. {call['module']}.{call['function']} {dump(call['args'])} {dump(call['kwargs'])}")
        print(f"   {dump(row['before'])} -> {dump(row['after'])}")
        if i in each:
            print(f"   {each[i]['verdict']}  {each[i]['reason']}")
            print("   " + cite(each[i]))
        else:
            print("   " + row["comparison"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    g = parser.add_mutually_exclusive_group()
    g.add_argument("--fetch", type=Path, help="Download pinned files into an empty directory")
    g.add_argument("--sources", type=Path, help="Verify every source snapshot and citation")
    g.add_argument("--collect", type=Path, help="Validate and save new slot responses")
    parser.add_argument("--prepare", type=Path, help="Create review slots from verified sources")
    parser.add_argument("--records", type=Path, default=TRIAL, help="Answer directory")
    parser.add_argument("--trust-code", action="store_true", help="Repeat the pinned calls on trusted sources")
    output = parser.add_mutually_exclusive_group()
    output.add_argument("--json", action="store_true")
    output.add_argument("--case", help="Show inputs, outcomes, reasons and citations for one case")
    a = parser.parse_args()
    if (a.case or a.json) and (a.prepare or a.fetch or a.collect):
        parser.error("Select output options only for replay")
    if a.trust_code and (not a.sources or a.prepare):
        parser.error("Use --trust-code only with --sources and without --prepare")
    if a.prepare and not a.sources:
        parser.error("--prepare requires --sources")
    if a.fetch:
        return download(inputs(), a.fetch)
    if a.prepare:
        return prepare(inputs(), a.sources, a.prepare)
    if a.collect:
        if a.records == TRIAL:
            parser.error("Select a new --records folder")
        return collect(a.collect, a.records)
    result = replay(a.sources, a.trust_code, a.records)
    if a.case is not None:
        if a.case not in result["cases"]:
            parser.error("Choose a case from " + ", ".join(sorted(result["cases"])))
        return show_case(a.case, a.records)
    if a.json:
        print(json.dumps(result, indent=2))
        return
    print("Guarantee Lab v0.20    Paired review of fixed probes")
    print(f"{'Outcome':36}{'One':>9}{'Each':>9}")
    for key, row in result["metrics"].items():
        cells = [str(row[arm]) + "/" + str(row["total"]) for arm in ARMS]
        print(f"{key.replace('_',' '):36}{cells[0]:>9}{cells[1]:>9}")
    print("No automatic release decision.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        sys.exit(str(exc)[:400])
