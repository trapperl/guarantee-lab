"""Audit an offline record, fetch pinned text snapshots, or rerun the trusted trial."""
import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

from discover import MAX_FILE, Review, Tree, digest, dump, eligible, require
from investigate import classify, investigate, read, validate

HERE = Path(__file__).resolve().parent / "trial"


def inputs():
    data = {n: read(HERE / (n + ".json")) for n in
            ("revisions", "plans", "traces", "observations", "manifest", "records", "freeze")}
    require(digest(data["revisions"]) == data["freeze"]["revisions"], "Revision drift")
    for n in ("plans", "traces", "observations", "manifest"):
        require(digest(data[n]) == data["records"][n], f"Record changed: {n}")
        require(data[n].keys() == data["revisions"].keys(), f"Cases missing from {n}")
    return data


def fetch(directory, data):
    """Materialize text only. Never import fetched modules as part of download."""
    directory.mkdir(parents=True, exist_ok=True)
    require(not any(directory.iterdir()), "Fetch into an empty directory")
    cache = {}
    for name, versions in data["manifest"].items():
        meta = data["revisions"][name]
        require(re.fullmatch(r"[a-z]+", name) and
                re.fullmatch(r"[\w.-]+/[\w.-]+", meta["repo"]), "Invalid repository")
        for side, files in versions.items():
            require(side in {"before", "after", "fix"} and re.fullmatch("[a-f0-9]{40}", meta[side]),
                    "Expected immutable commit")
            root = directory / name / side
            for path, sha in files.items():
                require(eligible(path) and not Path(path).is_absolute() and ".." not in Path(path).parts,
                        "Invalid manifest path")
                if sha not in cache:
                    url = f'https://raw.githubusercontent.com/{meta["repo"]}/{meta[side]}/{quote(path)}'
                    with urlopen(url, timeout=30) as response:
                        raw = response.read(MAX_FILE + 1)
                    require(len(raw) <= MAX_FILE and hashlib.sha256(raw).hexdigest() == sha,
                            f"Download mismatch for {path}")
                    cache[sha] = raw
                dest = root / path
                dest.parent.mkdir(exist_ok=True, parents=True)
                with dest.open("xb") as f:
                    f.write(cache[sha])


def case_report(data, name, directory=None, trusted=False):
    meta, plan, files, record = [data[key][name] for key in ("revisions", "plans", "manifest", "observations")]
    expected = {"before", "after", "fix"} if meta["fix"] else {"before", "after"}
    require(set(files) == expected, "Missing source tree")
    trees = {k: digest(v) for k, v in files.items()}
    require(trees == record["trees"], "Wrong source tree")
    pin = digest(["v0.18", meta["intent"], {k: trees[k] for k in ("before", "after")}])
    require(pin == plan["pin"] == record["pin"] == data["freeze"][name], "Wrong plan pin")
    require(digest(plan) == record["plan_hash"] and record["releaseAuthorized"] is False,
            "Invalid or unbound report")
    require(plan["assessment"] == record["assessment"] and plan["claim"] == record["claim"],
            "Mismatched finding")
    if directory is not None:
        base = directory / name
        review = Review(base / "before", base / "after", meta["intent"])
        fix = base / "fix" if meta["fix"] else None
        if fix is not None:
            require(Tree(fix).pin == trees["fix"], "Wrong repair")
        require(validate(review, plan) == record["citations"], "Citation drift")
        if trusted:
            measured = investigate(review, plan, trusted=True, fix=fix)
            require(dump(measured) == dump(record), f"Live observation differs: {name}")
    require(not trusted or directory is not None, "Live replay requires snapshots")
    changed = {path for path in set(files["before"]) | set(files["after"])
               if files["before"].get(path) != files["after"].get(path)}
    for src, cite in zip(plan["evidence"], record["citations"], strict=True):
        require(all(cite[k] == v for k, v in src.items()) and
                files[src["side"]][src["path"]] == cite["sha256"], "Citation mismatch")
    observations = record["observations"]
    require(len(observations) == len(plan["probes"]), "Missing observation")
    counts, restored = Counter(), []
    for i, row in enumerate(observations, 1):
        state = classify(row["before"], row["after"])
        require(row["probe"] == i and state == row["comparison"], "Inconsistent comparison")
        counts[state] += 1
        if meta["fix"]:
            back = (None if state == "unknown" or row["fix"]["kind"] == "unknown" else
                    state.startswith("changed") and dump(row["fix"]) == dump(row["before"]))
            require(back is row["restored"], "Inconsistent restoration")
            if back and state == "changed":
                restored.append(i)
    return dict(assessment=plan["assessment"], before_files=len(files["before"]), changed_files=len(changed),
                citations=len(plan["evidence"]), outside_diff=sum(e["path"] not in changed for e in plan["evidence"]),
                probes=len(observations), differences=counts["changed"]+counts["changed_from_exception"],
                unchanged=counts["same"], unknown=counts["unknown"], restored_prior_returns=restored)


def replay(directory=None, trusted=False):
    data = inputs()
    return {"mode": "live" if trusted else ("sources" if directory else "recorded"),
            "cases": {k: case_report(data, k, directory, trusted) for k in data["revisions"]},
            "releaseAuthorized": False}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    opt = p.add_mutually_exclusive_group()
    opt.add_argument("--fetch", type=Path, help="download pinned sources to a new or empty folder, no execution")
    opt.add_argument("--sources", type=Path, help="check source pins and excerpts")
    p.add_argument("--trust-code", action="store_true", help="rerun approved calls on those sources")
    a = p.parse_args()
    if a.trust_code and not a.sources:
        p.error("--trust-code requires --sources")
    if a.fetch:
        fetch(a.fetch, inputs())
    print(json.dumps(replay(a.fetch or a.sources, a.trust_code), indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError) as exc:
        print(str(exc)[:400], file=sys.stderr)
        sys.exit(2)
