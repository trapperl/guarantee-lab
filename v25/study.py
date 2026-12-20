"""Audit the paired caller study. The default reads saved data without running snapshots."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

import checks
import records
from desk import dump, ledger, require
from records import ARMS, TRIAL
from scoring import report, score_case


def audit(data, reviews, replays, sources=None, *, trusted=False, jobs=1):
    """Return a scored report and the evidence used for each pair."""
    require(type(trusted) is bool, "Trust must be a boolean")
    require(not trusted or sources is not None, "Trusted replay needs source snapshots")
    require(replays is not None or trusted, "Need saved data or an approved replay")

    def run(name):
        folder = sources / name if sources else None
        pair = reviews[name]
        saved = replays[name] if replays is not None else None
        if trusted:
            current = checks.replay_case(data, name, pair, folder, trusted=True)
            if saved is not None:
                require(dump(saved) == dump(current), f"Replay drift in {name}")
            saved = current
        # replay_case already checked citations, sources and all accepted commands.
        result = score_case(data, name, pair, saved, None if trusted else folder)
        return name, result, saved

    with ThreadPoolExecutor(max_workers=jobs) as pool:
        rows = list(pool.map(run, data["cases"]))
    return report({n: score for n, score, _ in rows}), {n: saved for n, _, saved in rows}


def describe(summary):
    print("Group        Cases   Known    Plain   With Lab    Inputs (plain/lab)")
    for name, row in [*summary["groups"].items(), ("overall", summary["overall"])]:
        p, lab = row["plain"], row["lab"]
        print(f"{name:12}{row['cases']:6}{row['known']:8}{p['primary']['hits']:9}"
              f"{lab['primary']['hits']:11}    {p['inputs']}/{lab['inputs']}")
    row = summary["overall"]
    print("Lab wins / ties / plain wins:", row["lab_wins"], row["ties"], row["plain_wins"])
    p = row["sign_test_p"]
    print("Two-sided sign test:", p if p is not None else "no non-tied pairs")
    for arm in ARMS:
        side = row[arm]
        print(arm, "linked", side["linked"]["hits"], "complete", side["primary"]["complete"],
              "of", row["positives"], "controls", side["control_statuses"],
              "unsupported", side["unsupported"], "outside", side["outside"])
    for name, case in summary["cases"].items():
        for arm in ARMS:
            for claim in case[arm]["claims"]:
                if not claim["linked"]:
                    print(name, arm, dump(claim))


def show(name, case, pair):
    print(name, case["group"], "known changed callers:", case["total"])
    for arm in ARMS:
        score, entry = case[arm], pair[arm]
        print(arm, score["status"], "hits", score["primary"], "linked", score["linked"],
              "inputs", score["inputs"])
        answer = entry["answer"]
        if answer is None:
            continue
        log = ledger(entry["events"])
        for (_, _, reason), claim in zip(answer["findings"], score["claims"]):
            print(" ", reason, "—", claim["outcome"], claim["relation"])
            for i in (claim["direct"], claim["input"]):
                if i:
                    row = log[i - 1]
                    print("   ", i, dump(row["call"]), dump(row["before"]), "->", dump(row["after"]))
        print(" ", answer["note"])
        print(" ", dump(answer["evidence"]))


def main():
    data = records.load()
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path, help="Verify pinned snapshots and citations")
    p.add_argument("--trust-code", action="store_true", help="Allow running trusted project code")
    p.add_argument("--jobs", type=int, default=1, choices=range(1, 9), help="Parallel cases")
    p.add_argument("--reviews", type=Path, default=TRIAL / "reviews")
    p.add_argument("--replays", type=Path, help="Saved replay directory (default trial/replays)")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--case", choices=sorted(data["cases"]))
    mode.add_argument("--json", action="store_true")
    mode.add_argument("--fetch", type=Path, help="Download pinned sources to an empty directory")
    mode.add_argument("--prepare", type=Path, help="Make new reviewer rooms from --sources")
    mode.add_argument("--collect", nargs=2, type=Path, metavar=("ROOMS", "DEST"))
    mode.add_argument("--record", type=Path, help="Create fresh replay records in a new directory")
    a = p.parse_args()
    if a.trust_code and (not a.sources or a.prepare or a.fetch or a.collect):
        p.error("--trust-code requires a replay with --sources")
    if a.record and (not a.trust_code or a.replays or a.record.exists()):
        p.error("--record needs a new directory, --sources and --trust-code, without --replays")
    if a.fetch:
        return records.download(data, a.fetch)
    if a.prepare:
        if not a.sources:
            p.error("Provide --sources")
        return records.prepare(data, a.sources, a.prepare)
    if a.collect:
        return records.collect(data, *a.collect)
    reviews = records.pairs(data, a.reviews)
    replays = None if a.record else records.pairs(data, a.replays or TRIAL / "replays")
    summary, used = audit(data, reviews, replays, a.sources, trusted=a.trust_code, jobs=a.jobs)
    if a.record:
        records.store_pairs(used, a.record)
    if a.json:
        print(json.dumps(summary, indent=2, sort_keys=True))
    elif a.case:
        show(a.case, summary["cases"][a.case], reviews[a.case])
    else:
        describe(summary)


if __name__ == "__main__":
    main()
