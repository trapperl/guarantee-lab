"""Replay a file of approved Python calls. No imports of the tested software here."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import re

from v26 import isolate, ordinary


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"),
                      allow_nan=False)


def digest(value):
    return sha256(canonical(value).encode()).hexdigest()


def known(obs):
    if type(obs) is not dict:
        return False
    if obs.get("kind") == "raise":
        name = obs.get("type")
        return set(obs) == {"kind", "type"} and type(name) is str and name.isidentifier()
    if set(obs) != {"kind", "value"} or obs["kind"] != "return":
        return False
    try:
        ordinary._json_value(obs["value"])
        ordinary._encode(obs)
    except (ValueError, TypeError, RecursionError):
        return False
    return True


def stable(runs):
    """Never turn two failures to measure into a compatibility claim."""
    if (type(runs) is list and len(runs) == 2 and all(map(known, runs))
            and canonical(runs[0]) == canonical(runs[1])):
        return runs[0]
    return None


def compare(before, after):
    if not known(before) or not known(after):
        return "unknown"
    return "same" if canonical(before) == canonical(after) else "changed"


def verify_claim(before, after, predicted):
    if predicted not in ("changed", "same"):
        raise ValueError("Predict 'changed' or 'same'")
    observed = compare(before, after)
    if observed == "unknown":
        return "unresolved"
    return "confirmed" if observed == predicted else "contradicted"


def route(entry):
    """Require both instrumented executions to reproduce the plain result and route."""
    runs = entry.get("traced")
    observation = stable(entry["plain"])
    if not observation or type(runs) is not list or len(runs) != 2:
        return "unknown"
    if not all(type(r) is dict and compare(observation, r.get("observation")) == "same"
               for r in runs):
        return "unknown"
    a, b = (r.get("trace") for r in runs)
    if type(a) is not dict or canonical(a) != canonical(b):
        return "unknown"
    hits, matched, frames = a.get("hits"), a.get("matched"), a.get("frames")
    if (type(hits) is not int or type(matched) is not int or not 0 <= matched <= hits
            or type(frames) is not list):
        return "unknown"
    if hits:
        if len(frames) < 2 or any(
                type(f) is not dict or not isinstance(f.get("path"), str)
                or not isinstance(f.get("function"), str) or type(f.get("line")) is not int
                or f["line"] < 1 for f in frames):
            return "unknown"
        status = "matched" if matched else "other_input"
    elif frames:
        return "unknown"
    else:
        status = "not_reached"
    return status if a.get("status") == status else "unknown"


def validate(plan):
    if not isinstance(plan, dict) or not plan:
        raise ValueError("Empty plan")
    for key, item in plan.items():
        if not re.fullmatch(r"[A-Za-z0-9._/-]+", key):
            raise ValueError("Invalid probe name")
        ordinary.check(item["call"])
        if "target" in item:
            target = plan[item["target"]]
            if "target" in target or target["call"]["import_root"] != item["call"]["import_root"]:
                raise ValueError("Trace a direct call in the same import root")


def record(plan, folders, *, jobs=2):
    """Use only preapproved, immutable snapshots in an isolated execution environment."""
    validate(plan)
    if type(jobs) is not int or not 1 <= jobs <= 8:
        raise ValueError("Choose 1 to 8 workers")

    def run(key):
        item = plan[key]
        folder, call = folders[item["project"]], item["call"]
        outcome = {"plain": [isolate.run(folder, call) for _ in range(2)]}
        if "target" in item:
            target = plan[item["target"]]["call"]
            outcome["traced"] = [isolate.run_traced(folder, call, target) for _ in range(2)]
        return key, outcome

    with ThreadPoolExecutor(max_workers=jobs) as pool:
        return dict(pool.map(run, plan))


def changes(plan, original, candidate):
    """Reject scope drift even when the resulting values happen to agree."""
    validate(plan)
    if any(run["scope"] != digest(plan) or set(run["cases"]) != set(plan)
           for run in (original, candidate)):
        raise ValueError("Different plan or missing records")
    return {key: compare(stable(original["cases"][key]["plain"]),
                         stable(candidate["cases"][key]["plain"])) for key in plan}
