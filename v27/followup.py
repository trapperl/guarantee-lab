"""Check the separate reviews and trace the failing example on all four releases."""
import argparse
import json
from pathlib import Path
import tempfile

from . import memory
from .capture import plan, read
from .ordinary_review import probe
from .snapshots import HERE, VERSIONS, prepare, write
from .study import audit, outcome, require

KEY = "upstream/ftfy-width-soft-hyphen"
SAVED = HERE / "followup.json"


def requests():
    return {version: read(HERE / "reviews" / (version + ".json")) for version in VERSIONS[1:]}


def inspect_plan():
    example = plan()[KEY]
    direct = dict(example["call"], module="wcwidth.wcwidth", function="wcswidth")
    return {"direct": dict(project="direct", call=direct), KEY: dict(example, target="direct")}


def record(cache):
    result = {"reviews": {}, "traces": {}}
    for version, review in requests().items():
        pairs = probe(cache, version, review["calls"])
        result["reviews"][version] = {"submission": memory.digest(review), "pairs": pairs}
    for version in VERSIONS:
        with tempfile.TemporaryDirectory() as tmp:
            folders = prepare(cache, Path(tmp), version)
            result["traces"][version] = memory.record(inspect_plan(), folders)
    return result


def check(result):
    evidence = audit(HERE / "evidence")
    for version, review in requests().items():
        call = plan()[KEY]["call"]
        entry = result["reviews"][version]
        require(entry["submission"] == memory.digest(review)
                and len(entry["pairs"]) == len(review["calls"]), "Review mismatch")
        idx = review["index"]
        require(type(idx) is int and 0 <= idx < len(review["calls"]) <= 12, "Missing call")
        require(review["calls"][idx] == [call["module"], call["function"], call["args"], {}]
                and "ftfy/formatting.py" in review["source"], "Different example")
        expected = [outcome(evidence[v], KEY) for v in (VERSIONS[0], version)]
        require(memory.canonical(entry["pairs"][idx]) == memory.canonical(expected),
                "Confirmation failed")
    for version in VERSIONS:
        data = result["traces"][version]
        expected = outcome(evidence[version], KEY)
        require(memory.route(data[KEY]) == "matched", "Trace could not link the example")
        for row in data.values():
            require(memory.compare(expected, memory.stable(row["plain"])) == "same",
                    "Direct or consumer result differed from the example")
    print("Verified three review calls and four linked replays of the same example.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute-isolated", type=Path, metavar="SOURCES")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.execute_isolated:
        if not args.output or args.output.exists():
            parser.error("Choose a new --output file")
        data = record(args.execute_isolated)
        write(args.output, (json.dumps(data, indent=2) + "\n").encode())
        check(data)
    else:
        check(read(args.output or SAVED))
