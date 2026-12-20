"""Study setup, pinned reference checks and submission preservation."""
from pathlib import Path
import random
import shutil
import sys
from types import SimpleNamespace

from desk import (BUDGET, COMMON, RUN, SIDES, digest, dump, history, inputs, inventory,
                  ledger, perform, pin, read, require, rows, save, validate)
import plain

HERE = Path(__file__).resolve().parent
TRIAL = HERE / "trial"
sys.path.insert(0, str(HERE.parent / "v18"))
from discover import Review
from effects import measure
from impact import impact, impact_request
from replay import fetch
from verification import verify_impact, verify_run

ARMS = ("plain", "lab")


def address(call):
    return (call["import_root"], call["module"], call["function"])


def assignment(meta, arm):
    return dict(intent=meta["intent"], root=meta["root"], pin=meta["pin"], arm=arm)


def schedule(cases):
    rng = random.Random(2525)
    ordered = sorted(cases)
    rng.shuffle(ordered)
    first = set(rng.sample(ordered, len(ordered)//2))
    return {f"r{i:02}{suffix}":dict(case=case, arm=arm)
            for i,case in enumerate(ordered, 1)
            for suffix,arm in zip("ab", ARMS if case in first else reversed(ARMS))}


def verify_source(folder, meta):
    require(pin(inventory(folder), meta["intent"]) == meta["pin"], "Unexpected snapshot")
    review = Review(folder / "before", folder / "after", meta["intent"])
    require(review.pin == meta["pin"], "Review pin mismatch")
    return review


def witness(review, direct, caller, *, trusted=False):
    require(trusted is True, "Trusted code required")
    packet = measure(review, dict(pin=review.pin, probes=[direct]), trusted=True)
    if not packet["required"]:
        return dict(packet=packet, report=None)
    request = impact_request(review, packet, 1, [caller])
    return dict(packet=packet, report=impact(review, packet, request, trusted=True))


def check_reference(meta, items):
    identities = set()
    context = SimpleNamespace(**meta)
    for item in items:
        report = item["report"]
        verify_impact(context, item["packet"], report)
        require(len(item["packet"]["rows"]) == len(report["rows"]) == 1 and
                type(item["effect"]) is bool, "Malformed reference")
        direct = report["target"]
        caller = report["downstream"]["rows"][0]["call"]
        require(address(direct) == (meta["root"], *meta["target"]) and
                address(caller) not in identities, "Reference identity mismatch")
        identities.add(address(caller))
        require(report["rows"][0]["relation"] == ("matched_changed" if item["effect"] else "matched_same"),
                "Reference effect drift")
    require(identities, "Empty reference case")


def load(trial=TRIAL):
    data = {k:read(trial / f"{k}.json") for k in ("cases", "manifest", "schedule")}
    cases = data["cases"]
    require(len(cases) == 20 and cases.keys() == data["manifest"].keys(), "Incomplete study")
    require(schedule(cases) == data["schedule"], "Assignment drift")
    data["references"] = {n:read(trial / "references" / (n+".json")) for n in cases}
    require(read(trial / "freeze.json") == {k:digest(v) for k,v in data.items()}, "Study drift")
    for n, meta in cases.items():
        require(meta["pin"] == pin(data["manifest"][n], meta["intent"]), "Input drift")
        check_reference(meta, data["references"][n])
    return data


def download(data, dest):
    cases = data["cases"]
    upstream = {n:files for n,files in data["manifest"].items() if cases[n]["repo"]}
    fetch(dest, dict(revisions=cases, manifest=upstream))
    for n,meta in cases.items():
        if n not in upstream:
            origin = HERE.parent / meta["version"] / "fixtures" / n
            for side in SIDES:
                shutil.copytree(origin / side, dest / n / side, ignore=shutil.ignore_patterns("__pycache__"))
        verify_source(dest / n, meta)


def prepare(data, directory, dest):
    dest.mkdir(parents=True)
    for slot, item in data["schedule"].items():
        name = item["case"]
        meta = data["cases"][name]
        origin = directory / name
        verify_source(origin, meta)
        for side in SIDES:
            shutil.copytree(origin / side, dest / slot / side, ignore=shutil.ignore_patterns("__pycache__"))
        save(dest / slot / "job.json", assignment(meta, item["arm"]))


def check_entry(meta, arm, entry, folder=None, *, trusted=False):
    require(type(trusted) is bool and (folder or not trusted), "Trust requires sources")
    job = assignment(meta, arm)
    events, answer = entry["events"], entry["answer"]
    log = ledger(events)
    if folder:
        verify_source(folder, meta)
    if answer is not None:
        require(events and events[0]["tool"] == "start" and "digest" in events[0], "No start")
        require(digest(job) == entry["job"] and digest(events) == entry["history"], "Changed submission")
        hashes = validate(answer, log, folder)
        require(len(entry["citations"]) == len(answer["evidence"]), "Missing citations")
        if folder:
            require(hashes == entry["citations"], "Citation drift")
    require(len(log) <= BUDGET, "Over budget")
    prior = []
    context = SimpleNamespace(**meta)
    for index, e in enumerate(events):
        tool = e["tool"]
        if "rejected" in e:
            require(e.keys() == {"rejected", "tool"}, "Invalid rejection")
            continue
        require(tool in COMMON or arm == "lab", "Restricted tool")
        require(e.keys() == ({"tool","trusted","digest","args"} | ({"output"} if tool in RUN else set()))
                and type(e["trusted"]) is bool and type(e["args"]) is dict, "Malformed event")
        if tool in RUN:
            args = e["args"]
            require(args.keys() == ({"calls","run","probe"} if tool == "impact" else {"calls"}),
                    "Invalid arguments")
            require(e["trusted"] and digest(e["output"]) == e["digest"], "Unbound execution")
            require(dump(inputs(job, args)) == dump([r["call"] for r in rows(e)]), "Call mismatch")
            if tool != "call":
                run = e["output"]["result"]
                verify_run(context, prior, run)
                require(("downstream" in run) == (tool == "impact") and
                        e["output"]["run"] == len(prior)+1 and
                        e["output"]["remaining"] == BUDGET-len(ledger(events[:index+1])), "Run mismatch")
                if tool == "impact":
                    i = args["run"]
                    require(type(i) is int and 1 <= i <= len(prior) and "downstream" not in prior[i-1]
                            and prior[i-1]["measurement"] == run["measurement"]
                            and type(args["probe"]) is int and args["probe"] == run["probe"],
                            "Wrong impact request")
                prior.append(run)
        if folder and (trusted or tool not in RUN):
            actual = perform(folder, job, events[:index], tool, e["args"], trusted=e["trusted"])
            require(digest(actual) == e["digest"], f"Changed {tool} output")
    return log


def collect(data, slots, dest):
    pairs = {n:{} for n in data["cases"]}
    for slot, item in data["schedule"].items():
        name, arm = item["case"], item["arm"]
        folder = slots / slot
        meta = data["cases"][name]
        require(read(folder / "job.json") == assignment(meta, arm), "Wrong job")
        file = folder / "answer.json"
        entry = dict(events=history(folder), **(read(file) if file.exists() else dict(answer=None)))
        check_entry(meta, arm, entry, folder)
        pairs[name][arm] = entry
    store_pairs(pairs, dest)


def store_pairs(pairs, dest):
    dest.mkdir(parents=True)
    for n, pair in pairs.items():
        save(dest / (n+".json"), pair)
    save(dest / "index.json", {k:digest(v) for k,v in pairs.items()})


def pairs(data, directory):
    index = read(directory / "index.json")
    require(index.keys() == data["cases"].keys(), "Missing cases")
    result = {}
    for n,hash_ in index.items():
        pair = result[n] = read(directory / (n+".json"))
        require(set(ARMS) == pair.keys() and digest(pair) == hash_, "Pair drift")
    return result
