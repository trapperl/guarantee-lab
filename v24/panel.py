"""Expose only the investigation tools for one prepared, trusted study slot."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import Review, digest, dump, require
from investigate import read, unique, validate_evidence
from session import AgentSession as LibrarySession

BUDGET = 8


class AgentSession(LibrarySession):
    """Preserve the original panel. Coverage was added after this experiment."""

    def _catalog(self):
        tools = super()._catalog()
        del tools["coverage"]
        return tools


def validate(answer, runs, review=None):
    require(type(answer) is dict and answer.keys() == {"label", "run", "row", "reason", "evidence", "gap"},
            "Expected label, run, row, reason, evidence and gap")
    label = answer["label"]
    require(label in ("propagated", "absorbed", "other", "uncertain"), "Unknown label")
    run, row = answer["run"], answer["row"]
    require(type(run) is type(row) is int, "Expected integer run and row")
    if (run, row) != (0, 0) or label != "uncertain":
        require(1 <= run <= len(runs) and "downstream" in runs[run-1] and
                1 <= row <= len(runs[run-1]["rows"]), "Choose an impact run and row")
    for key in ("reason", "gap"):
        text = answer[key]
        require(type(text) is str and len(text) <= 1200 and (key == "gap" or text.strip()),
                "Give a short explanation")
    evidence = answer["evidence"]
    require(type(evidence) is list and 1 <= len(evidence) <= 6, "Cite one to six ranges")
    refs = []
    for side, path, start, end in evidence:
        require(side in ("before", "after") and type(path) is str and
                type(start) is type(end) is int and 1 <= start <= end < start + 80, "Invalid range")
        refs.append(dict(side=side, path=path, start=start, end=end))
    return validate_evidence(review, refs, maximum=6) if review else refs


def approved(tool, request):
    # The pinned study trees contain only simple top-level modules, except
    # the CPython snapshot. Avoid importing setup scripts, docs and tests.
    for call in request["probes"]:
        root, module = call["import_root"], call["module"]
        if root == "Lib/email" and module in {"_parseaddr", "utils"}:
            continue
        if (root != "." or "." in module or module in {"setup", "tests", "conf"}
                or module.startswith("test_") or module.endswith("_test")):
            return False
    return True


def events(slot):
    path = slot / "events.jsonl"
    if not path.exists():
        return []
    return [json.loads(s, object_pairs_hook=unique) for s in path.read_bytes().splitlines()]


def append(slot, event):
    with (slot / "events.jsonl").open("a", encoding="utf-8") as f:
        print(json.dumps(event, ensure_ascii=True, separators=(",", ":")), file=f)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("slot", type=Path)
    parser.add_argument("tool")
    parser.add_argument("arguments", nargs="?", default="{}", help="JSON object or - for stdin")
    parser.add_argument("--trust-code", action="store_true", help="Execute the prepared study code")
    a = parser.parse_args()
    slot = a.slot
    job = read(slot / "assignment.json")
    review = Review(slot / "before", slot / "after", job["intent"])
    require(review.pin == job["pin"], "Source drift")
    dest = slot / "answer.json"
    require(not dest.exists(), "Already submitted")
    history = events(slot)
    runs = [e["result"] for e in history if "result" in e]
    session = AgentSession(review, budget=BUDGET, approve=approved, trusted=a.trust_code, records=runs)
    try:
        raw = sys.stdin.read(262145) if a.arguments == "-" else a.arguments
        require(len(raw) <= 262144, "Request too large")
        args = json.loads(raw, object_pairs_hook=unique)
        require(type(args) is dict, "Expected a JSON object")
        event = dict(tool=a.tool, arguments=args)
        if a.tool == "submit":
            citations = validate(args, runs, review)
            with dest.open("x", encoding="utf-8") as f:
                print(dump(dict(answer=args, job=digest(job), evidence_hash=digest(citations),
                                history=digest(history))), file=f)
            print("submitted")
            return
        if a.tool == "tools":
            require(not args, "tools takes no arguments")
            output = session.tools()
        else:
            output = session.invoke(a.tool, args)
        event.update(trusted=a.trust_code, digest=digest(output))
        if a.tool in ("probe", "impact"):
            event["result"] = output["result"]
    except (ValueError, TypeError, KeyError, RecursionError) as error:
        append(slot, dict(tool=a.tool, rejected=type(error).__name__))
        raise
    append(slot, event)
    print(json.dumps(output, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
        sys.exit(str(error)[:400])
