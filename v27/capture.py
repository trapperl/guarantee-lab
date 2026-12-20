"""Record evidence from explicitly approved snapshots, always using isolated workers."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import platform
import tempfile

from . import assertions, memory
from .snapshots import HERE, PROJECTS, SOURCES, VERSIONS, prepare, write


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def plan():
    """A name binds one specific consumer call to a specific dependency input."""
    cases = {}

    def add(name, project, module, function, text, **metadata):
        call = dict(import_root=".", module=module, function=function, args=[text], kwargs={})
        cases[name] = dict(project=project, call=call, **metadata)

    for label, text in read(HERE / "inputs.json").items():
        target = "width/" + label
        add(target, "direct", "wcwidth.wcwidth", "wcswidth", text)
        for project, interfaces in PROJECTS.items():
            for name in interfaces:
                add(name + "/" + label, project, "render", name, text, target=target)
    for test in read(HERE / "historical.json"):
        project = test["id"].split("-")[0]
        key = "upstream/" + test["id"]
        if key in cases or project not in PROJECTS:
            raise ValueError("Invalid historical example")
        cases[key] = dict(project=project, call=dict(import_root=".", **test["call"]),
                          expected=dict(kind="return", value=test["expected"]), source=test["source"])
    memory.validate(cases)
    return cases


def context(version):
    files = ("render.py", "history_adapter.py", "../v26/isolate.py",
             "../v26/ordinary.py", "../v18/runner.py")
    return {
        "version": version,
        "sources": memory.digest({p: SOURCES[p] for p in (*PROJECTS, version)}),
        "adapters_and_workers": {name: sha256((HERE / name).read_bytes()).hexdigest()
                                 for name in files},
    }


def serialize(record):
    # One complete observation bundle per line. Preserve both runs even on agreement.
    rows = [json.dumps(k) + ":" + memory.canonical(v) for k, v in record["cases"].items()]
    meta = {k: v for k, v in record.items() if k != "cases"}
    return (memory.canonical(meta)[:-1] + ',"cases":{\n' + ",\n".join(rows) + "\n}}\n").encode()


def now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def capture(cache, output, version, jobs):
    path = output / (version + ".json")
    if path.exists():
        raise FileExistsError(path)
    pending = plan()
    original = None
    if version != VERSIONS[0]:
        original = read(output / (VERSIONS[0] + ".json"))
        if (original["plan"] != pending or original["scope"] != memory.digest(pending)
                or original["context"] != context(VERSIONS[0])
                or original["python"] != platform.python_version()):
            raise ValueError("Baseline mismatch")
        pending = original["plan"]
    result = dict(context=context(version), python=platform.python_version(),
                  scope=memory.digest(pending), started=now())
    if original is None:
        result["plan"] = pending
    else:
        result["baseline"] = memory.digest(original)
    with tempfile.TemporaryDirectory() as tmp:
        folders = prepare(cache, Path(tmp), version)
        result["cases"] = memory.record(pending, folders, jobs=jobs)
        if original is not None:
            def check(key):
                item = pending[key]
                expected = memory.stable(original["cases"][key]["plain"])
                actual, verdict = assertions.check(folders[item["project"]], item["call"], expected)
                return key, dict(actual=actual, verdict=verdict)

            keys = [key for key, item in pending.items() if "target" in item]
            with ThreadPoolExecutor(max_workers=jobs) as pool:
                for key, assertion in pool.map(check, keys):
                    result["cases"][key]["assertion"] = assertion
    result["completed"] = now()
    write(path, serialize(result))
    count = sum(memory.stable(row["plain"]) is not None for row in result["cases"].values())
    print(f"{path}   {count}/{len(pending)} repeatable observations", flush=True)
    if not count:
        raise RuntimeError("Worker failure. See saved attempt.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-isolated", action="store_true", required=True)
    parser.add_argument("--sources", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--jobs", type=int, default=2)
    parser.add_argument("stage", choices=["baseline", "upgrades"])
    options = parser.parse_args()
    selected = VERSIONS[:1] if options.stage == "baseline" else VERSIONS[1:]
    for ver in selected:
        capture(options.sources, options.output, ver, options.jobs)
