"""Collect submitted sessions or reconstruct a trusted measurement pass."""
import argparse
import json
import shutil
from pathlib import Path

from study import PASSES, Tree, digest, load_inputs, read, require, submissions
from discover import Review
from investigate import investigate, validate


def save(path, value):
    with path.open("x", encoding="utf8") as f:
        print(json.dumps(value, ensure_ascii=False, indent=2), file=f)


def prepare(sources, dest):
    """Prepare fresh review inputs, withholding repairs and targets."""
    data = load_inputs()
    require(not any(dest.iterdir()), "Use an empty assignment directory")
    for name, meta in data["revisions"].items():
        for arm in PASSES:
            slot = dest / f"{name}-{arm}"
            for side in ("before", "after"):
                root = sources / name / side
                hashes = data["manifest"][name][side]
                require(Tree(root).hashes == hashes, "Source drift")
                for rel in hashes:
                    out = slot / side / rel
                    out.parent.mkdir(exist_ok=True, parents=True)
                    shutil.copyfile(root / rel, out)
            save(slot / "assignment.json", dict(pin=data["freeze"][name], intent=meta["intent"]))


def collect(sessions, dest):
    data = load_inputs()
    plans, traces = {}, {}
    for name, meta in data["revisions"].items():
        plans[name], traces[name] = {}, {}
        for arm in PASSES:
            root = sessions / f"{name}-{arm}"
            plan = read(root / "plan.json")
            review = Review(root / "before", root / "after", meta["intent"])
            require(review.pin == data["freeze"][name], "Assignment drift")
            validate(review, plan)
            plans[name][arm] = plan
            traces[name][arm] = [json.loads(s) for s in (root / "trace.jsonl").read_text().splitlines()]
    save(dest / "plans.json", plans)
    save(dest / "traces.json", traces)
    save(dest / "submissions.json", dict(plans=digest(plans), traces=digest(traces)))


def measure(sources, folder):
    data = load_inputs()
    submissions(data, folder)
    for arm in PASSES:
        reports = {}
        for name, meta in data["revisions"].items():
            base = sources / name
            for side, hashes in data["manifest"][name].items():
                require(Tree(base / side).hashes == hashes, "Source drift")
            review = Review(base / "before", base / "after", meta["intent"])
            fix = base / "fix" if meta["fix"] else None
            reports[name] = investigate(review, data["plans"][name][arm], trusted=True, fix=fix)
        save(folder / f"observations-{arm}.json", reports)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--prepare", type=Path)
    g.add_argument("--sessions", type=Path)
    g.add_argument("--sources", type=Path)
    p.add_argument("--dest", type=Path, required=True)
    p.add_argument("--trust-code", action="store_true")
    a = p.parse_args()
    if bool(a.sources) != a.trust_code:
        p.error("Use --trust-code only and always with --sources")
    a.dest.mkdir(exist_ok=True, parents=True)
    if a.prepare:
        prepare(a.prepare, a.dest)
    elif a.sessions:
        collect(a.sessions, a.dest)
    else:
        measure(a.sources, a.dest)
