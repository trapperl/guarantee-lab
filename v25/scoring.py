"""Paired counts use fixed caller identities. A stronger link never gates the primary score."""
from collections import Counter
from math import comb

import records
from checks import caller_of, check_submission, verify_replays
from desk import BUDGET, RUN, SIDES, dump, rows


def sign_test(wins, losses):
    """Two-sided exact test conditional on the non-ties. No informative pairs => no test."""
    n = wins + losses
    if not n:
        return None
    return min(1., 2 * sum(comb(n, i) for i in range(min(wins, losses) + 1)) / 2**n)


def classify_claims(known, log, answer, states, links):
    claims = []
    for direct, caller, _ in (answer or {}).get("findings", []):
        name = records.address(log[caller - 1]["call"])
        outcome = states[caller - 1]
        primary = name in known and outcome == "changed"
        relation = links.get(str(caller), "wrong_target" if direct else "no_direct_input")
        linked = bool(primary and direct and states[direct - 1] == "changed"
                      and relation == "matched_changed")
        claims.append(dict(caller=name, input=caller, direct=direct, in_reference=name in known,
                           outcome=outcome, relation=relation, primary=primary, linked=linked))
    return claims


def score_case(data, name, pair, replays, folder=None):
    meta = data["cases"][name]
    examples = {dump([x["report"]["target"], caller_of(x["report"])])
                for x in data["references"][name] if x["effect"]}
    known = {records.address(caller_of(x["report"])) for x in data["references"][name]
             if x["effect"]}
    case = dict(group=meta["group"], known=sorted(known), total=len(known))
    caller_inputs = {}
    for arm in records.ARMS:
        entry = pair[arm]
        answer, events = entry["answer"], entry["events"]
        log = check_submission(meta, data["manifest"][name], arm, entry, folder)
        states, links = verify_replays(meta, entry, log, replays[arm])
        claims = classify_claims(known, log, answer, states, links)
        tools = Counter(e["tool"] for e in events if "rejected" not in e)
        runs = [e for e in events if e["tool"] in RUN and "output" in e]
        impacts = [e["output"]["result"] for e in runs if e["tool"] == "impact"]
        traces = {dump([r["target"], row["call"]]) for r in impacts
                  for row, trace in zip(r["downstream"]["rows"], r["rows"])
                  if trace["relation"] == "matched_changed"}
        nominated = {dump([log[c["direct"]-1]["call"], log[c["input"]-1]["call"]])
                     for c in claims if c["primary"] and c["direct"]}
        caller_inputs[arm] = {dump(log[c["input"]-1]["call"]) for c in claims if c["primary"]}
        case[arm] = dict(
            status=answer["status"] if answer else "missing",
            primary=sum(x["primary"] for x in claims), linked=sum(x["linked"] for x in claims),
            claims=claims, inputs=len(log), tools=dict(tools),
            rejected=sum("rejected" in e for e in events),
            unknown=sum(r[s]["kind"] == "unknown" for r in log for s in SIDES),
            relations=dict(Counter(t["relation"] for r in impacts for t in r["rows"])),
            by_tool={k: sum(len(rows(e)) for e in runs if e["tool"] == k) for k in sorted(RUN)},
            traced_during_review=len(traces & nominated), exact_reference=len(examples & nominated),
            unverified=states.count("unverified"), citations=len(entry.get("citations", [])))
    case["same_caller_input"] = len(caller_inputs["plain"] & caller_inputs["lab"])
    return case


def arm_summary(cases, arm):
    positive = [c for c in cases if c["total"]]
    controls = [c[arm] for c in cases if not c["total"]]
    reviews = [c[arm] for c in cases]
    total = sum(c["total"] for c in cases)
    result = {}
    for key in ("primary", "linked"):
        hits = sum(r[key] for r in reviews)
        fractions = [c[arm][key] / c["total"] for c in positive]
        result[key] = dict(hits=hits, pooled=hits / total if total else None,
                           mean=sum(fractions) / len(positive) if positive else None,
                           complete=fractions.count(1.0))
    result.update({k: sum(r[k] for r in reviews) for k in
                   ("inputs", "unknown", "rejected", "unverified", "citations",
                    "traced_during_review", "exact_reference")})
    result.update(
        at_budget=sum(r["inputs"] == BUDGET for r in reviews),
        requests=dict(sum((Counter(r["tools"]) for r in reviews), Counter())),
        relations=dict(sum((Counter(r["relations"]) for r in reviews), Counter())),
        by_tool=dict(sum((Counter(r["by_tool"]) for r in reviews), Counter())),
        usage=dict(Counter(tool for r in reviews for tool in r["tools"])),
        statuses=dict(Counter(r["status"] for r in reviews)),
        control_statuses=dict(Counter(r["status"] for r in controls)),
        control_claims=sum(len(r["claims"]) for r in controls),
        outside=sum(not claim["in_reference"] for r in reviews for claim in r["claims"]),
        unsupported=sum(claim["outcome"] != "changed" for r in reviews for claim in r["claims"]))
    return result


def summarize(cases):
    deltas = [c["lab"]["primary"] - c["plain"]["primary"] for c in cases]
    wins, losses = sum(d > 0 for d in deltas), sum(d < 0 for d in deltas)
    return dict(cases=len(cases), positives=sum(c["total"] > 0 for c in cases),
                known=sum(c["total"] for c in cases),
                same_caller_input=sum(c["same_caller_input"] for c in cases),
                lab_wins=wins, ties=deltas.count(0), plain_wins=losses,
                sign_test_p=sign_test(wins, losses),
                **{arm: arm_summary(cases, arm) for arm in records.ARMS})


def report(cases):
    items = list(cases.values())
    groups = {k: summarize([c for c in items if c["group"] == k])
              for k in ("new", "earlier", "upstream")}
    return dict(overall=summarize(items), groups=groups, cases=cases)
