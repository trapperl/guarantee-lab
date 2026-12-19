"""Independently check the example reports with Python sets. Run with Python 3."""
import itertools
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]
U8 = range(256)
FIELDS = ("inputs", "ambiguous", "impossible", "violations", "unique")


def expected_reports():
    """Define the five policies directly, without reading Rattle or the checker."""
    counts = {name: dict.fromkeys(FIELDS, 0)
              for name in ("weak", "group", "split", "reject", "conflict")}
    changed = 0
    for available, requested in itertools.product(U8, repeat=2):
        group = requested if requested <= available else 0
        split = min(available, requested)
        limits = set(range(split + 1))
        whole = limits & {group}
        partial = limits & {split}
        changed += whole != partial
        cases = {
            "weak": (limits, group),
            "group": (whole, group),
            "split": (partial, split),
            "reject": (whole, 0),
            "conflict": (whole & {0}, group),
        }
        for name, (allowed, actual) in cases.items():
            row = counts[name]
            row["inputs"] += 1
            row["impossible"] += len(allowed) == 0
            row["unique"] += len(allowed) == 1
            row["ambiguous"] += len(allowed) > 1
            row["violations"] += actual not in allowed
    return counts, changed


def compare(label, expected, *args):
    # Deliberate failures still produce a report and can return a nonzero status.
    run = subprocess.run(["node", "check.js", "--json", *args],
                         cwd=ROOT, capture_output=True, text=True, timeout=60)
    try:
        report = json.loads(run.stdout)
    except json.JSONDecodeError as error:
        raise RuntimeError(
            f"{label} produced no valid JSON (exit {run.returncode})\n"
            f"{run.stderr}\n{run.stdout[:500]}"
        ) from error
    if not isinstance(report, dict):
        raise AssertionError(f"{label} expected a JSON object")
    for field, value in expected.items():
        found = report.get(field)
        if type(found) is not int or found != value:
            raise AssertionError(f"{label}.{field} expected {value}, got {found!r}")
    print(f"PASS {label}", ", ".join(f"{k}={v}" for k, v in expected.items()))


def main():
    expected, changed = expected_reports()
    for name, row in expected.items():
        compare(name, row, f"examples/{name}.rt")
    compare("group to split", {"changed": changed},
            "--baseline", "examples/group.rt", "examples/split.rt")


if __name__ == "__main__":
    main()
