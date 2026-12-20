"""Check the public pilot counts, optionally recomputing them from the private archive."""
import argparse
from collections import Counter
import hashlib
from pathlib import Path

import study
import archive
import prepare
from review import HERE, digest, dump, read, require


def check(private=None):
    cases = prepare.roster()
    schedule = prepare.schedule(cases)
    require(dump(schedule) == dump(read(HERE / "schedule.json")), "Schedule changed")
    baseline = read(HERE / "baseline.json")
    published = read(HERE / "aggregate.json")
    require(baseline["slots"] == len(schedule), "Assignment count changed")
    require(baseline["submissions"] == sum(a["n"] - a["statuses"]["missing"]
                                           for a in published["arms"].values()), "Submission count")
    pairs = published["paired"]
    require(pairs["n"] == len(cases) == pairs["wins"] + pairs["losses"] + pairs["ties"]
            and pairs["ties"] == pairs["both"] + pairs["neither"], "Paired totals disagree")
    for key, arm in published["arms"].items():
        require(sum(arm["statuses"].values()) == arm["n"] == pairs["n"], "Status counts")
        require(arm["primary"] == pairs["both"] + pairs["wins" if key == "lab" else "losses"],
                "Primary counts")
        require(arm["primary"] + arm["unchanged_alerts"] + arm["unverified_alerts"] ==
                arm["statuses"]["concern"], "Alert totals")
        require(arm["inputs"] == arm["changed"] + arm["same"] + arm["unverified"]
                and arm["unverified"] == arm["unknown"] + arm["inconsistent"], "Input counts")
    if private is not None:
        screening = read(private / "screening.json")
        require(digest(screening) == read(HERE / "roster.json")["screening_digest"],
                "Screening record drift")
        selected = Counter((r["repo"], r["number"]) for r in screening if r["reason"] == "eligible")
        require(selected == Counter((r["repo"], r["number"]) for r in cases.values()),
                "Cohort does not match screening")
        path = private / "submissions.json"
        require(hashlib.sha256(path.read_bytes()).hexdigest() == baseline["submissions_sha256"],
                "Private submissions do not match the timestamped archive")
        raw = read(path)
        archive.verify(raw)
        results = study.summarize(raw, read(private / "replays.json"), cases, schedule)
        require(dump(results) == dump(read(private / "results.json")), "Saved score drift")
        require(dump({k: results[k] for k in published}) == dump(published), "Aggregate drift")
    print(f"{len(cases)} PRs and {len(schedule)} assignments verified")
    print("Recomputed private scores" if private is not None else "Checked published totals only")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--private", type=Path)
    check(parser.parse_args().private)
