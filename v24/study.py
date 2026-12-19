"""Audit downstream discovery, optionally regenerating evidence from trusted snapshots."""
import argparse
from collections import Counter
import json
from pathlib import Path
from types import SimpleNamespace

from records import (BUDGET, RELATIONS, REPEATS, TRIAL, collect, digest, download, dump, inputs,
                     job, prepare, require, reviews, source, validate)
from panel import AgentSession, approved
from effects import measure
from impact import impact, impact_request
from verification import verify_run


def reference(data, name, review):
    target = data["targets"][name]
    packet = measure(review, dict(pin=review.pin, probes=[target["target"]]), trusted=True)
    require(dump(packet) == dump(data["packets"][name]), f"Direct replay mismatch for {name}")
    request = impact_request(review, packet, 1, [target["entry"]])
    actual = impact(review, packet, request, trusted=True)
    require(dump(actual) == dump(data["reports"][name]), f"Impact replay mismatch for {name}")


def check_run(context, event, runs, remaining):
    args, tool, result = (event[k] for k in ("arguments", "tool", "result"))
    require(event["trusted"] is True and tool in ("impact", "probe"), "Unexpected execution")
    verify_run(context, runs, result)
    if tool == "impact":
        require(args.keys() == {"run", "probe", "probes"} and "downstream" in result,
                "Invalid impact request")
        index = args["run"]
        require(type(index) is int and 1 <= index <= len(runs) and
                "downstream" not in runs[index-1] and type(args["probe"]) is int and
                result["probe"] == args["probe"] and
                result["measurement"] == runs[index-1]["measurement"], "Incorrect impact target")
    else:
        require(args.keys() == {"probes"} and "downstream" not in result, "Invalid probe request")
    calls = [row["call"] for row in result.get("downstream", result)["rows"]]
    require(dump(args["probes"]) == dump(calls) and approved(tool, args), "Wrong or unapproved calls")
    remaining -= len(calls)
    require(remaining >= 0, "Call budget exceeded")
    output = dict(run=len(runs)+1, remaining=remaining, result=result)
    require(event["digest"] == digest(output), "Run output mismatch")
    return remaining


def check_entry(meta, entry, review=None, *, trusted=False):
    require(type(trusted) is bool and (review is not None or not trusted), "Trust requires sources")
    history = entry["events"]
    if entry["answer"] is not None:
        require(entry["job"] == digest(job(meta)) and entry["history"] == digest(history),
                "Submission binding mismatch")
        require(history and history[0]["tool"] == "brief" and "digest" in history[0], "Missing initial brief")
    context = review or SimpleNamespace(**job(meta))
    runs, remaining = [], BUDGET
    allowed = {"brief", "files", "definitions", "grep", "show", "callers", "paths", "suggest",
               "plan", "challenge", "contracts", "status", "result", "probe", "impact", "tools"}
    for event in history:
        tool = event["tool"]
        if "rejected" in event:
            require(event.keys() == {"tool", "rejected"}, "Unexpected rejected event")
            continue
        require(tool in allowed, "Unavailable study tool")
        execute = tool in ("probe", "impact")
        keys = {"tool", "arguments", "digest", "trusted"}
        require(event.keys() == (keys | {"result"} if execute else keys) and
                type(event["trusted"]) is bool and type(event["arguments"]) is dict, "Invalid event")
        if execute:
            remaining = check_run(context, event, runs, remaining)
        if review and (trusted or not execute):
            session = AgentSession(review, budget=BUDGET, approve=approved,
                                   records=runs, trusted=event["trusted"])
            output = session.tools() if tool == "tools" else session.invoke(tool, event["arguments"])
            require(event["digest"] == digest(output), f"Different {tool} response")
        if execute:
            runs.append(event["result"])
    if entry["answer"] is not None:
        cites = validate(entry["answer"], runs, review)
        if review:
            require(digest(cites) == entry["evidence_hash"], "Source evidence changed")
    return runs


def _identity(call):
    return tuple(call[k] for k in ("import_root", "module", "function"))


def score(target, entry, runs):
    events, answer = entry["events"], entry["answer"] or {}
    result = dict(label=answer.get("label"), gap=answer.get("gap"), relation=None,
                  citations=len(answer.get("evidence", [])), success=False, reference=False,
                  exact=False, tools=Counter(e["tool"] for e in events if "digest" in e),
                  rejected=Counter(e["tool"] for e in events if "rejected" in e),
                  direct=0, downstream=0, unknown=0, unknown_traces=0,
                  first_change=None, first_propagation=None, selected_attempt=None)
    for i, run in enumerate(runs, 1):
        tracing = "downstream" in run
        for row in run.get("downstream", run)["rows"]:
            result["unknown"] += row["comparison"] == "unknown"
            if tracing:
                result["downstream"] += 1
                relation = run["rows"][row["probe"]-1]["relation"]
                result["unknown_traces"] += relation == "unknown"
                if result["first_propagation"] is None and relation == "matched_changed":
                    result["first_propagation"] = result["downstream"]
                if (i, row["probe"]) == (answer.get("run"), answer.get("row")):
                    result["selected_attempt"] = result["downstream"]
            else:
                result["direct"] += 1
                if result["first_change"] is None and row["probe"] in run["required"]:
                    result["first_change"] = result["direct"]
    if not answer.get("run"):
        return result
    report = runs[answer["run"]-1]
    selected = answer["row"]-1
    row = report["downstream"]["rows"][selected]
    relation = report["rows"][selected]["relation"]
    expected = target["expected"]
    correct = (answer["label"] == expected and relation == RELATIONS[expected] and
               (expected == "propagated" or row["comparison"] == "same"))
    pair = [report["target"], row["call"]]
    reference_pair = [target["target"], target["entry"]]
    same = all(_identity(a) == _identity(b) for a,b in zip(pair, reference_pair))
    result.update(success=correct, reference=correct and same,
                  exact=correct and dump(pair) == dump(reference_pair),
                  relation=relation, target=pair[0], caller=pair[1])
    return result


def audit(data, records, directory=None, *, trusted=False):
    require(type(trusted) is bool and (directory is not None or not trusted), "Trust requires sources")
    result = {}
    for name, meta in data["cases"].items():
        review = source(directory / name, meta) if directory else None
        if trusted:
            reference(data, name, review)
        target = data["targets"][name]
        pair = result[name] = dict(group=meta["group"], expected=target["expected"])
        for arm in REPEATS:
            entry = records[name][arm]
            runs = check_entry(meta, entry, review, trusted=trusted)
            pair[arm] = score(target, entry, runs)
    return result


def summarize(result):
    def pairs(names, metric):
        sizes = [sum(result[n][a][metric] for a in REPEATS) for n in names]
        return dict(cases=len(names), successes=sum(sizes), both=sizes.count(2),
                    either=len(names)-sizes.count(0), split=[n for n,k in zip(names, sizes) if k == 1],
                    neither=[n for n,k in zip(names, sizes) if not k])

    pos = [n for n,v in result.items() if v["expected"] == "propagated"]
    controls = [n for n in result if n not in pos]
    slots = {n+"-"+a:v[a] for n,v in result.items() for a in REPEATS}
    positive = [result[n][a] for n in pos for a in REPEATS if result[n][a]["success"]]
    summary = dict(all=pairs(result, "success"), positive=pairs(pos, "success"),
                   reference=pairs(pos, "reference"), exact=pairs(pos, "exact"),
                   controls=pairs(controls, "success"))
    for group in ("fresh", "prior", "upstream"):
        summary[group] = pairs([n for n in pos if result[n]["group"] == group], "success")
    summary.update(
        agreement=sum(bool(v["a"]["label"]) and v["a"]["label"] == v["b"]["label"]
                      for v in result.values()),
        false_links=[n+"-"+a for n in controls for a in REPEATS if result[n][a]["label"] == "propagated"],
        missing=[s for s,r in slots.items() if r["label"] is None],
        gaps={s:r["gap"] for s,r in slots.items() if r["gap"]},
        later_change=sum(r["first_change"] > 1 for r in positive),
        later_propagation=sum(r["first_propagation"] > 1 for r in positive),
        budgets=Counter(r["direct"] + r["downstream"] for r in slots.values()),
        totals={k:sum(r[k] for r in slots.values())
                for k in ("direct", "downstream", "unknown", "unknown_traces", "citations")})
    summary["same_calls"] = sum(
        "caller" in v["a"] and "caller" in v["b"] and
        all(dump(v["a"][k]) == dump(v["b"][k]) for k in ("target", "caller"))
        for v in result.values())
    for key in ("tools", "rejected"):
        summary[key] = sum((r[key] for r in slots.values()), Counter())
    summary["users"] = Counter(t for r in slots.values() for t in r["tools"])
    return summary


def show(meta, pair, scores):
    print(meta["intent"])
    for arm in REPEATS:
        entry, scorecard = pair[arm], scores[arm]
        answer = entry["answer"]
        if not answer:
            print(arm, "missing")
            continue
        print(arm, answer["label"], scorecard["relation"], answer["reason"])
        if answer["run"]:
            runs = [e["result"] for e in entry["events"] if "result" in e]
            report = runs[answer["run"]-1]
            idx = answer["row"]-1
            packet = next(r for r in runs if "downstream" not in r and
                          r["measurement"] == report["measurement"])
            for row in (packet["rows"][report["probe"]-1], report["downstream"]["rows"][idx]):
                print(" ", dump(row["call"]), dump(row["before"]), "->", dump(row["after"]))
            for side in ("before", "after"):
                print(" ", side, [f["function"] for f in report["rows"][idx][side]["frames"]])
        print(" ", answer["evidence"])
        if answer["gap"]:
            print(" ", answer["gap"])


def main():
    data = inputs()
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path, help="Check snapshots, citations and tool responses")
    p.add_argument("--trust-code", action="store_true", help="Execute trusted calls on both revisions")
    p.add_argument("--reviews", type=Path, default=TRIAL / "reviews")
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--case", choices=data["cases"].keys())
    mode.add_argument("--json", action="store_true")
    mode.add_argument("--fetch", type=Path)
    mode.add_argument("--prepare", type=Path)
    mode.add_argument("--collect", nargs=2, type=Path, metavar=("SLOTS", "DEST"))
    a = p.parse_args()
    if a.trust_code and (not a.sources or a.prepare or a.fetch or a.collect):
        p.error("Trust requires a replay with --sources")
    if a.fetch:
        return download(data, a.fetch)
    if a.prepare:
        if not a.sources:
            p.error("Provide --sources for preparation")
        return prepare(data, a.sources, a.prepare)
    if a.collect:
        return collect(data, *a.collect)
    records = reviews(data, a.reviews)
    result = audit(data, records, a.sources, trusted=a.trust_code)
    summary = summarize(result)
    if a.case:
        show(data["cases"][a.case], records[a.case], result[a.case])
    elif a.json:
        print(json.dumps(dict(summary=summary, cases=result), indent=2))
    else:
        for key, value in summary.items():
            print(key, dump(value))


if __name__ == "__main__":
    main()
