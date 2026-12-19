"""Separate, retrospective review of public callers outside the original submissions."""
import argparse
from collections import Counter
import json
from pathlib import Path
from types import SimpleNamespace

from records import TRIAL, digest, dump, inputs, job, read, require, reviews, source
from impact import impact, impact_request
from session import AgentSession
from study import check_entry
from verification import verify_impact


def address(call):
    return tuple(call[k] for k in ("import_root", "module", "function"))


def candidates(data, directory):
    index = {}
    for name, meta in data["cases"].items():
        review = source(directory / name, meta)
        session = AgentSession(review, records=[data["packets"][name]])
        result = session.invoke("coverage", dict(run=1))
        require(not result["truncated"] and not result["unparsed_count"], "Incomplete source scan")
        index[name] = result["untried"]
    return index


def audit_reach(data, records, index, followup, directory=None, *, trusted=False):
    require(type(trusted) is bool and (directory is not None or not trusted), "Trust requires sources")
    require(index.keys() == data["cases"].keys() and followup.keys() <= index.keys(), "Unexpected cases")
    if directory:
        require(dump(index) == dump(candidates(data, directory)), "Candidate drift")
    totals, relations, rows = Counter(), Counter(), {}
    for name, meta in data["cases"].items():
        packet = data["packets"][name]
        target = address(packet["rows"][0]["call"])
        planned = {address(call) for call in index[name]}
        tried = set()
        for entry in records[name].values():
            check_entry(meta, entry)
            for e in entry["events"]:
                report = e.get("result", {})
                if "downstream" in report and address(report["target"]) == target:
                    for row in report["downstream"]["rows"]:
                        tried.add(address(row["call"]))
        extra = {}
        review = source(directory / name, meta) if directory else SimpleNamespace(**job(meta))
        for report in followup.get(name, []):
            verify_impact(review, packet, report)
            calls = [r["call"] for r in report["downstream"]["rows"]]
            if trusted:
                request = impact_request(review, packet, 1, calls)
                actual = impact(review, packet, request, trusted=True)
                require(dump(actual) == dump(report), f"Follow-up drift for {name}")
            for call, trace in zip(calls, report["rows"]):
                key = address(call)
                require(key not in extra, "Repeated follow-up")
                extra[key] = trace["relation"]
                relations[trace["relation"]] += 1
        require(extra.keys() == planned-tried, f"Follow-up must cover untested callers for {name}")
        totals.update(candidates=len(planned), attempted=len(tried & planned), outside=len(tried-planned),
                      untried=len(extra), cases_with_untried=int(bool(extra)))
        if extra:
            rows[name] = {".".join(k[1:]):relation for k,relation in extra.items()}
    return dict(totals=totals, followup=relations, cases=rows)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sources", type=Path)
    p.add_argument("--trust-code", action="store_true")
    a = p.parse_args()
    data = inputs()
    records = reviews(data, TRIAL / "reviews")
    index, followup = (read(TRIAL / (k + ".json")) for k in ("candidates", "followup"))
    require(read(TRIAL / "reach.json") == dict(candidates=digest(index), followup=digest(followup)),
            "Follow-up record changed")
    result = audit_reach(data, records, index, followup, a.sources, trusted=a.trust_code)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
