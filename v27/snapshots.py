"""Fetch pinned Python files or assemble read-only worker inputs from a verified cache."""
import argparse
from hashlib import sha1
import json
from pathlib import Path
import re
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
SOURCES = json.loads((HERE / "sources.json").read_text(encoding="utf-8"))
PROJECTS = {"tabulate": ("rows", "single"), "prettytable": ("grid", "csv_text"),
            "ftfy": ("centered", "minimum")}
VERSIONS = ("0.2.13", "0.2.14", "0.3.0", "0.9.6")


def files(name, *, include_tests=False):
    meta = SOURCES[name]
    if (name not in (*PROJECTS, *VERSIONS) or not re.fullmatch("[a-f0-9]{40}", meta["commit"])
            or not re.fullmatch(r"[\w-]+/[\w-]+", meta["repo"])):
        raise ValueError("Invalid source")
    pins = meta["files"].copy()
    if include_tests:
        tests = json.loads((HERE / "review_files.json").read_text(encoding="utf-8"))
        pins.update(tests.get(name, {}))
    for path, blob in pins.items():
        if not re.fullmatch(r"(?:\w+/)*\w+\.py", path):
            raise ValueError("Invalid package path")
        relative = Path(path).relative_to(meta["root"]) if path in meta["files"] else None
        yield path, blob, relative


def verify(data, blob):
    # Match the existing Git object ID before copying any file into a worker.
    if sha1(f"blob {len(data)}\0".encode() + data).hexdigest() != blob:
        raise ValueError(f"Source differs from Git blob {blob}")
    return data


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("xb") as output:
        output.write(data)


def fetch(cache):
    cache.mkdir(parents=True)
    for name, meta in SOURCES.items():
        base = f'https://raw.githubusercontent.com/{meta["repo"]}/{meta["commit"]}'
        for path, blob, _ in files(name, include_tests=True):
            with urlopen(f"{base}/{path}", timeout=30) as response:
                write(cache / name / path, verify(response.read(2**20 + 1), blob))


def prepare(cache, directory, version):
    if version not in VERSIONS:
        raise ValueError("Unpinned upgrade")
    folders = {}
    for project in ("direct", *PROJECTS):
        root = directory / project
        root.mkdir()
        folders[project] = root
        for name in ([version] if project == "direct" else [version, project]):
            for path, blob, relative in files(name):
                data = (cache / name / path).read_bytes()
                write(root / relative, verify(data, blob))
        if project != "direct":
            write(root / "render.py", (HERE / "render.py").read_bytes())
        if project == "prettytable":
            write(root / "history_adapter.py", (HERE / "history_adapter.py").read_bytes())
    return folders


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", type=Path, required=True)
    fetch(parser.parse_args().fetch)
