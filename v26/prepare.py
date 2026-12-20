"""Check the v0.26 roster, prepare each pair, or fetch only the pinned UTF-8 sources."""
import argparse
import hashlib
from pathlib import Path
import random
import re
import shutil
from urllib.parse import quote
from urllib.request import urlopen

from review import HERE, desk, read, require, save


def schedule(names):
    names = list(names)
    first = set(random.Random(26).sample(names, len(names) // 2))
    return {f"p{i:02}{suffix}": (name, arm)
            for i, name in enumerate(names, 1)
            for suffix, arm in zip("ab", ("lab", "plain") if name in first else ("plain", "lab"))}


def roster():
    data = read(HERE / "roster.json")
    require(len(data["cases"]) == 25 and len({c["repo"] for c in data["cases"].values()}) == 5,
            "Unexpected enrollment")
    require(len({(c["repo"], c["number"]) for c in data["cases"].values()}) == 25, "Duplicate PR")
    for name, meta in data["cases"].items():
        require(re.fullmatch(r"\d+-\d+", name) and re.fullmatch(r"[\w.-]+/[\w.-]+", meta["repo"]),
                "Invalid source")
        require(desk.pin(meta["files"], meta["intent"]) == meta["pin"], "Wrong source digest")
    return data["cases"]


def job(meta, arm):
    return dict(arm=arm, **{key: meta[key] for key in
                          ("pin", "intent", "root", "module", "functions", "restrictions")})


def fetch(cases, target):
    target.mkdir(parents=True)
    for name, meta in cases.items():
        for side in desk.SIDES:
            ref = meta[side]
            require(re.fullmatch("[0-9a-f]{40}", ref), "Invalid Git revision")
            for path, sha in meta["files"][side].items():
                require(not Path(path).is_absolute() and ".." not in Path(path).parts
                        and path.endswith(".py"), "Unexpected path")
                url = f'https://raw.githubusercontent.com/{meta["repo"]}/{ref}/{quote(path)}'
                with urlopen(url, timeout=30) as response:
                    raw = response.read(2**20 + 1)
                require(hashlib.sha256(raw).hexdigest() == sha, f"Download mismatch for {path}")
                dest = target / name / side / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                with dest.open("xb") as f:
                    f.write(raw)


def prepare(cases, sources, rooms):
    rooms.mkdir(parents=True)
    for slot, (name, arm) in schedule(cases).items():
        source, dest = sources / name, rooms / slot
        require(desk.inventory(source) == cases[name]["files"], "Source drift")
        for side in desk.SIDES:
            shutil.copytree(source / side, dest / side)
        save(dest / "job.json", job(cases[name], arm))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group(required=True)
    group.add_argument("--fetch", type=Path)
    group.add_argument("--prepare", type=Path, nargs=2, metavar=("SOURCES", "ROOMS"))
    args = p.parse_args()
    cases = roster()
    if args.fetch:
        fetch(cases, args.fetch)
    else:
        prepare(cases, *args.prepare)
