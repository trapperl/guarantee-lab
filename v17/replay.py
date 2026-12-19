"""Replay the frozen v0.17 reviewer comparison on Python 3.12, offline."""
import argparse
import hashlib
import json
from pathlib import Path

from check import check, risk
from probes import django_cases, pallets_cases, python_cases, sphinx_cases

ROOT = Path(__file__).resolve().parent
IDS = [f"P{n:02}" for n in range(1, 21)]
FIELDS = {"id", "verdict", "input", "old", "new", "quote", "reason"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def verify(pins, root=ROOT):
    for filename, expected in pins.items():
        data = (root / filename).read_bytes()
        require(hashlib.sha256(data).hexdigest() == expected, f"Changed study file: {filename}")


def index(records):
    require([row["id"] for row in records] == IDS, "Missing, duplicate or reordered cases")
    return {row["id"]: row for row in records}


def validate_review(records, judgments, key):
    review = index(records)
    for uid, row in review.items():
        require(set(row) == FIELDS and all(isinstance(t, str) for t in row.values()), uid)
        require(row["verdict"] in {"flag", "clear", "unsure"} and row["reason"].strip(), uid)
    require({k for k, r in review.items() if r["verdict"] == "flag"} == set(judgments),
            "Every raw flag needs exactly one assessment")
    for uid, ruling in judgments.items():
        require(type(ruling["match"]) is bool and ruling["why"].strip(), uid)
        require(not ruling["match"] or key[uid]["label"] == "regression", "Control credited")
    return review


def pool(states, both=False):
    if (all if both else any)(s == "flag" for s in states):
        return "flag"
    return "clear" if all(s == "clear" for s in states) else "unsure"


def score(ids, targets, reports, judgments, roles, both=False):
    hits, other, controls, holds, clear = [], [], [], [], []
    flags = 0
    for uid in ids:
        states = [reports[role][uid] for role in roles]
        flags += states.count("flag")
        decision = pool(states, both)
        matches = [reports[role][uid] == "flag" and judgments[role][uid]["match"] for role in roles]
        if decision == "unsure":
            holds.append(uid)
        elif decision == "clear":
            clear.append(uid)
        elif uid not in targets:
            controls.append(uid)
        elif (all if both else any)(matches):
            hits.append(uid)
        else:
            other.append(uid)
    return dict(hits=hits, missed=sorted(targets-set(hits)), other=other, controls=controls,
                unsure=holds, clear=clear, surfaced=len(hits)+len(controls)+len(other),
                submitted_flags=flags)


def replay():
    for f in ("freeze", "responses", "exploration", "additional"):
        verify(read(f"trial/{f}.json"))
    packets = index(read("trial/packets.json"))
    key = index(read("trial/key.json"))
    targets = {uid for uid in IDS if key[uid]["label"] == "regression"}
    require(len(targets) == sum(v["label"] == "intentional" for v in key.values()) == 10,
            "Expected ten target and ten control changes")
    require(len({v["sha"] for v in key.values()}) == 20, "Duplicate changes")
    for p in packets.values():
        require(set(p) == {"id", "before", "after", "intent", "context"}, "Unexpected reviewer field")
    judgments = read("trial/assessments.json")
    judgments["D"] = read("trial/followup-assessments.json")
    raw, checked, sizes = {}, {}, {}
    for role in "ABCD":
        file = f"trial/{role}.json"
        findings = validate_review(read(file), judgments[role], key)
        sizes[role] = (ROOT / file).stat().st_size
        raw[role] = {uid: f["verdict"] for uid, f in findings.items()}
        checked[role] = {uid: check(packets[uid], f) for uid, f in findings.items()}
    screen = {k: risk(p) for k, p in packets.items()}
    screened = {k for k, lines in screen.items() if lines}

    def compare(readings, assessments):
        result = {}
        for role in "ABC":
            result[role] = score(IDS, targets, raw, assessments, role)
            result[role + "+check"] = score(IDS, targets, readings, assessments, role)
        for pair in ("AB", "AC"):
            for both in (False, True):
                name = pair + (" both" if both else " union")
                result[name] = score(IDS, targets, readings, assessments, pair, both)
        return result

    primary = compare(checked, judgments)
    for role in ("AB union", "AC union"):
        r = primary[role]
        r["added"] = sorted(set(r["hits"]) - set(primary["A+check"]["hits"]))
        r["added_controls"] = sorted(set(r["controls"]) - set(primary["A+check"]["controls"]))
    # Sensitivity analysis only. Two string inputs take the same lossy path as Decimal.
    generous = {r: {i: j.copy() for i, j in items.items()} for r, items in judgments.items()}
    for role in "AB":
        generous[role]["P12"]["match"] = True
    alternative = compare(checked, generous)
    followup = {"D": score(IDS, targets, raw, judgments, "D"),
                "AD union": score(IDS, targets, checked, judgments, "AD"),
                "AD unfiltered": score(IDS, targets, raw, judgments, "AD")}
    followup["AD union"]["added"] = sorted(set(followup["AD union"]["hits"]) -
                                          set(primary["A+check"]["hits"]))
    return dict(primary=primary, sensitivity={k: len(v["hits"]) for k, v in alternative.items()},
                exploratory=followup, same_raw_verdicts=sum(raw["A"][i] == raw["B"][i] == raw["C"][i] for i in IDS),
                screen=dict(targets=sorted(screened & targets), controls=sorted(screened-targets),
                            unsure=sorted(set(IDS)-screened), lines=screen),
                packet_bytes=(ROOT / "trial/packets.json").stat().st_size, reply_bytes=sizes,
                releaseAuthorized=False)


def examples():
    require(__debug__, "Run without -O so probe assertions are enabled")
    packets = index(read("trial/packets.json"))
    measured = {}
    for module in (pallets_cases, django_cases, python_cases, sphinx_cases):
        observations = module.run(packets)
        require(not measured.keys() & observations.keys(), "Repeated probe")
        measured.update(observations)
    require(sorted(measured) == IDS, "Incomplete probe set")
    return {"reductions": dict(sorted(measured.items())), "other_inputs": {**pallets_cases.secondary(), "P12": django_cases.alternate_inputs()}}


def summary(report):
    print("                     Hits/10  Other*  Controls/10  Unsure  Cases surfaced")
    for section in ("primary", "exploratory"):
        print(section)
        for name, row in report[section].items():
            print(f'{name:20} {len(row["hits"]):5} {len(row["other"]):7} {len(row["controls"]):11} '
                  f'{len(row["unsure"]):8} {row["surfaced"]:10}')
    s = report["screen"]
    print("* Other = flagged target changes without the documented failure.")
    print(f'Static screen selects {len(s["targets"])}/10 targets and {len(s["controls"])}/10 controls for review.')
    print("Crediting the two P12 strings gives", report["sensitivity"])
    print("Three-way agreement on raw case verdicts:", report["same_raw_verdicts"], "/ 20")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    opts = parser.add_mutually_exclusive_group()
    opts.add_argument("--json", action="store_true", help="detailed scorecard")
    opts.add_argument("--examples", action="store_true", help="run separate behavior reductions")
    opts.add_argument("--brief", choices=list("ABCD"), help="export a reviewer input without the key")
    args = parser.parse_args()
    if args.brief:
        verify(read("trial/freeze.json"))
        prompts = read("prompts.json")
        prompt = prompts["ordinary" if args.brief in "AB" else "challenge"]
        data = {"cases": read("trial/packets.json")}
        if args.brief == "D":
            prompt = (ROOT / "followup.md").read_text(encoding="utf-8").split("## Reviewer brief")[1]
            verify(read("trial/responses.json"))
            data["first_review"] = read("trial/A.json")
        print(json.dumps({"prompt": prompt.strip() + " " + prompts["common"], **data}, indent=2))
        return
    report = replay()
    if args.examples or args.json:
        print(json.dumps(examples() if args.examples else report, indent=2))
    else:
        summary(report)


if __name__ == "__main__":
    main()
