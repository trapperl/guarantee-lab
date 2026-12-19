"""Read one isolated comparison and collect a source-cited review, without imports from the project."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import Review, digest, dump, require
from investigate import read, unique, validate_evidence
from effects import assess, _verify, VERDICTS


def expand(packet, arm, answers):
    def evidence(refs):
        return [dict(side=s, path=p, start=i, end=j) for s,p,i,j in refs]

    require(type(answers) is list, "Expected a JSON array")
    if arm == "each":
        return dict(measurement=packet["measurement"], decisions=[
            dict(probe=i, verdict=v, reason=r, evidence=evidence(e)) for i,v,r,e in answers])
    require(arm == "one" and len(answers) == 4, "Expected one verdict with its support")
    verdict, probes, reason, refs = answers
    return dict(measurement=packet["measurement"], verdict=verdict, probes=probes,
                reason=reason, evidence=evidence(refs))


def single(packet, response):
    require(set(response) == {"measurement", "verdict", "probes", "reason", "evidence"}
            and response["measurement"] == packet["measurement"], "Incorrect response")
    ids, reason = response["probes"], response["reason"]
    require(type(reason) is str and reason.strip() and len(reason) <= 1500, "Give a short reason")
    require(type(ids) is list and all(type(i) is int and i in packet["required"] for i in ids)
            and len(ids) == len(set(ids)), "List only changed probe numbers, once each")
    if packet["required"]:
        require(response["verdict"] in VERDICTS and ids, "Give a verdict and supporting probes")
    else:
        require(response["verdict"] == "same" and not ids, "No observed changes")
    return response["verdict"]


def evaluate(review, packet, arm, response):
    if arm == "each":
        return assess(review, packet, response)
    _verify(review, packet)
    verdict = single(packet, response)
    return dict(verdict=verdict, evidence=validate_evidence(review, response["evidence"], maximum=6))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("slot", type=Path)
    p.add_argument("action", choices=("brief", "show", "search", "submit"))
    p.add_argument("params", nargs="*")
    a = p.parse_args()
    job = read(a.slot / "assignment.json")
    arm, packet = job["arm"], job["packet"]
    review = Review(a.slot / "before", a.slot / "after", packet["intent"])
    _verify(review, packet)
    if a.action == "brief":
        result = dict(arm=arm, intent=review.intent, measurements=packet["rows"],
                      changed_probes=packet["required"], source=review.brief())
    elif a.action == "show":
        side,path,start,end = a.params
        result = review.excerpt(side, path, int(start), int(end))
        result["lines"] = [f"{i} {s}" for i,s in enumerate(result["lines"], int(start))]
    elif a.action == "search":
        result = review.search(*a.params)
    else:
        answers = json.loads(sys.stdin.read(262145), object_pairs_hook=unique)
        response = expand(packet, arm, answers)
        report = evaluate(review, packet, arm, response)
        with (a.slot / "answer.json").open("x", encoding="utf8") as f:
            print(dump(dict(response=response, report_hash=digest(report))), file=f)
        result = "submitted"
    print(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError) as error:
        sys.exit(str(error)[:400])
