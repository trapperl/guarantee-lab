"""Host desk for one v0.26 reviewer. Run this program in a dedicated process."""
from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import isolate
import ordinary

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "v25"), str(HERE.parent / "v18")]
import desk
import runner
from desk import BUDGET, RUN, SIDES, digest, dump, ledger, read, require, rows, save


def isolated(root, probe, *, traced=False, target=None):
    if traced:
        return isolate.run_traced(root, probe, target)
    return isolate.run_probe(root, probe)


# Reuse the frozen accounting and session APIs. Replace both worker boundaries
# before importing any session code. No execution through the old launchers.
runner._run = isolated
desk.plain = SimpleNamespace(run=isolate.run, check=ordinary.check)


def now():
    return datetime.now(timezone.utc).isoformat()


def approved(job, call):
    ordinary.check(call)
    require(call["import_root"] == job["root"] and call["module"] == job["module"]
            and call["function"] in job["functions"], "Use only the listed functions")
    require(len(dump(call)) <= 4096, "Use a small input")
    name, args, kwargs = call["function"], call["args"], call["kwargs"]
    if name == "get_timezone":
        require((args == [""] and not kwargs) or (not args and kwargs == {"zone": ""}),
                "Only the empty time zone name is approved")
    if name == "random_product":
        require(all(type(x) in (str, list) and len(x) <= 1 for x in args)
                and type(kwargs.get("repeat", 1)) is int and abs(kwargs.get("repeat", 1)) <= 6,
                "Use singleton pools with small integer repeats")
    if name == "ios_platforms":
        require((args or "version" in kwargs) and (len(args) > 1 or "multiarch" in kwargs),
                "Use explicit version and multiarch")
    if name == "parse_template_string":
        require(not any(k in kwargs for k in ("callback", "method_map")), "Literal text only")


def perform(folder, job, events, tool, args):
    require(type(args) is dict, "Use one JSON object")
    if tool in RUN:
        for call in desk.inputs(job, args):
            approved(job, call)
    return desk.perform(folder, job, events, tool, args, trusted=tool in RUN)


def validate(folder, events, answer):
    require(type(answer) is dict and set(answer) == {"status", "input", "evidence", "note"},
            "Expected status, input, evidence and note")
    require(answer["status"] in ("concern", "quiet", "uncertain", "blocked"), "Unknown status")
    log = ledger(events)
    i = answer["input"]
    require(type(i) is int and 0 <= i <= len(log), "Invalid input number")
    if answer["status"] == "concern":
        require(i != 0, "A concern needs an observed input")
    envelope = dict(status="none", findings=[], note=answer["note"], evidence=answer["evidence"])
    return desk.validate(envelope, log, folder)


def main():
    if len(sys.argv) not in (3, 4):
        raise ValueError("Usage: review.py ROOM TOOL [JSON or -]")
    folder, tool = Path(sys.argv[1]), sys.argv[2]
    job = read(folder / "job.json")
    require(desk.pin(desk.inventory(folder), job["intent"]) == job["pin"], "Source drift")
    require(not (folder / "answer.json").exists(), "Already submitted")
    events = desk.history(folder)
    log = ledger(events)
    require(events or tool == "start", "Use start first")
    start = now()
    try:
        data = sys.argv[3] if len(sys.argv) == 4 else "{}"
        if data == "-":
            data = sys.stdin.read(65537)
        require(len(data) <= 65536, "Input too large")
        args = json.loads(data, object_pairs_hook=desk.unique)
        dump(args)
        if tool == "submit":
            citations = validate(folder, events, args)
            save(folder / "answer.json", dict(job=digest(job), history=digest(events),
                 answer=args, citations=citations, submitted=now()))
            print("submitted")
            return
        result = perform(folder, job, events, tool, args)
        event = dict(tool=tool, args=args, digest=digest(result), started=start, ended=now())
        if tool in RUN:
            event["output"] = result
            count = len(rows(event))
            result = dict(ids=list(range(len(log)+1, len(log)+count+1)),
                          remaining=BUDGET-len(log)-count, output=result)
    except (TypeError, KeyError, ValueError, RecursionError, OSError) as exc:
        desk.append(folder, dict(tool=tool, rejected=type(exc).__name__, started=start, ended=now()))
        raise
    desk.append(folder, event)
    print(dump(result))


if __name__ == "__main__":
    try:
        main()
    except (TypeError, KeyError, ValueError, RecursionError, OSError) as exc:
        sys.exit(str(exc)[:400])
