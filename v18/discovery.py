"""Plan small differential tests from source evidence and measured counterexamples."""
import ast
from copy import deepcopy
import math
from pathlib import PurePosixPath
import re

if __package__:
    from .callers import callers
    from .discover import digest, dump, family, require
    from .effects import _fields, _fresh, _verify
    from .investigate import validate_probes
    from .runner import _request
else:
    from callers import callers
    from discover import digest, dump, family, require
    from effects import _fields, _fresh, _verify
    from investigate import validate_probes
    from runner import _request


def _round_robin(streams):
    pending = [iter(stream) for stream in streams]
    while pending:
        active = []
        for stream in pending:
            item = next(stream, None)
            if item is not None:
                active.append(stream)
                yield item
        pending = active


def _source_targets(review):
    """Infer import paths only for edited public, top-level Python functions."""
    seen = set()
    for patch in review.brief()["patches"]:
        path = patch["path"]
        if not path.endswith(".py") or family(path) != "code":
            continue
        parts = list(PurePosixPath(path).with_suffix("").parts)
        root = parts.pop(0) if parts[0] in ("src", "Lib") and len(parts) > 1 else "."
        if parts[-1] == "__init__":
            parts.pop()
        for tree in review.trees.values():
            if path not in tree.files:
                continue
            try:
                body = ast.parse("\n".join(tree.files[path])).body
            except (ValueError, SyntaxError, RecursionError):
                continue
            for node in body:
                if (not isinstance(node, ast.FunctionDef) or node.name.startswith("_")
                        or node.name not in patch["symbols"] or (path, node.name) in seen):
                    continue
                target = dict(import_root=root, module=".".join(parts), function=node.name)
                try:
                    _request(dict(target, args=[], kwargs={}))
                except ValueError:
                    continue
                seen.add((path, node.name))
                yield target
                if len(seen) == 6:
                    return


def _signature(review, call):
    """Recover keyword names from the old public definition when available."""
    module = call["module"].replace(".", "/")
    source = str(PurePosixPath(call["import_root"]) / module)
    tree = review.trees["before"]
    for path in (source + ".py", source + "/__init__.py"):
        if path not in tree.files:
            continue
        try:
            body = ast.parse("\n".join(tree.files[path])).body
        except (ValueError, SyntaxError, RecursionError):
            continue
        for node in body:
            if isinstance(node, ast.FunctionDef) and node.name == call["function"]:
                return ([None] * len(node.args.posonlyargs)
                        + [a.arg for a in node.args.args])
    return []


def _values(value):
    """Small, deterministic changes. Preserve JSON types where practical."""
    if type(value) is bool:
        yield not value, "flip the flag"
    elif type(value) in (int, float):
        yield 0, "test the zero boundary"
        if type(value) is float:
            yield math.nextafter(value, -math.inf), "adjacent float below"
            yield math.nextafter(value, math.inf), "adjacent float above"
        yield value - 1, "one below"
        yield value + 1, "one above"
        yield -1, "negative input"
        yield 1, "small positive input"
    elif type(value) is str:
        yield "", "empty text"
        # Compare ordinary separators, whitespace and punctuation in structured text.
        for match in list(re.finditer(r"\d+", value))[:2]:
            for number in ("0", "01"):
                yield value[:match.start()] + number + value[match.end():], "vary a numeric component"
        if value.isdecimal():
            yield "0" + value, "leading zero"
            yield int(value) if len(value) <= 18 else 0, "numeric representation"
        for sep in (";", "#", "?", " ", "\t", "-", "_", "."):
            pos = value.rfind(".")
            pos = pos if pos > 0 else max(1, len(value)//2)
            yield value[:pos] + sep + "1" + value[pos:], "insert a separator"
        yield value.strip() if value != value.strip() else value + " ", "edge whitespace"
        yield value[:1], "one character"
        yield value.swapcase(), "case handling"
    elif type(value) is list:
        yield [], "empty list"
        if value:
            yield value[:1], "one item"
            yield value + [value[0]], "repeat the first item"
            yield list(reversed(value)), "reverse the order"
            yield value[:-1], "drop the last item"
    elif type(value) is dict:
        yield {}, "empty object"
        for key in sorted(value)[:3]:
            yield {k:v for k,v in value.items() if k != key}, "omit a key"
    elif value is None:
        yield 0, "distinguish zero and missing"
        yield "", "distinguish empty and missing"


def _positions(call):
    return [("args", i) for i in range(len(call["args"]))] + [
        ("kwargs", k) for k in sorted(call["kwargs"])]


def _vary(call, location):
    field, key = location
    old = call[field][key]
    for value, reason in _values(old):
        candidate = deepcopy(call)
        candidate[field][key] = value
        yield candidate, f"{field}[{key!r}] · {reason}"


def _neighbors(call, names):
    args = call["args"]
    if args and len(args) <= len(names) and all(names[:len(args)]):
        kwargs = dict(zip(names, args))
        if not kwargs.keys() & call["kwargs"].keys():
            yield dict(call, args=[], kwargs={**kwargs, **call["kwargs"]}), "try the original keyword names"
    for key in sorted(call["kwargs"])[:4]:
        kwargs = dict(call["kwargs"])
        del kwargs[key]
        yield dict(call, kwargs=kwargs), f"omit {key} and exercise its default"
    positions = _positions(call)[:12]
    for field, key in positions:
        x = call[field][key]
        for other, idx in positions:
            y = call[other][idx]
            if type(x) in (int, float) and type(y) is type(x) and y != x:
                candidate = deepcopy(call)
                candidate[field][key] = y
                yield candidate, "make two numeric arguments equal"
                break
    yield from _round_robin(_vary(call, p) for p in positions)


def _midpoints(rows):
    for i, left in enumerate(rows):
        for right in rows[i+1:]:
            a, b = left["call"], right["call"]
            if ((left["comparison"] == right["comparison"]
                     and dump(left["before"]) == dump(right["before"])
                     and dump(left["after"]) == dump(right["after"])) or
                    "unknown" in (left["comparison"], right["comparison"]) or
                    not all(a[k] == b[k] for k in ("import_root", "module", "function"))
                    or _positions(a) != _positions(b)):
                continue
            changed = [(f,k) for f,k in _positions(a) if dump(a[f][k]) != dump(b[f][k])]
            if len(changed) != 1:
                continue
            f,k = changed[0]
            x,y = a[f][k], b[f][k]
            if type(x) not in (int, float) or type(x) is not type(y):
                continue
            mid = (x+y)//2 if type(x) is int else x/2 + y/2
            if mid not in (x, y):
                candidate = deepcopy(a)
                candidate[f][k] = mid
                yield candidate, "bisect differing observations", [left["probe"], right["probe"]], None


def _mutate(call, names, parents, source):
    for candidate, reason in _neighbors(call, names):
        yield candidate, reason, parents, source


def _mine(review, target, names, bootstrap):
    if len(target["function"]) > 128:
        return
    examples = []
    for hit in callers(review, target["function"], limit=30)["hits"]:
        if "args" not in hit:
            continue
        source = {k:hit[k] for k in ("side", "path", "start", "end")}
        call = dict(target, args=hit["args"], kwargs=hit["kwargs"])
        examples.append((call, f"reuse a literal {hit['kind']} example", [], source))
    if not bootstrap:
        yield from examples
        return
    # Start with observed callers, then interleave nearby inputs even on large suites.
    yield from examples[:2]
    streams = [_mutate(c, names, [], source) for c, _, _, source in examples[:3]]
    yield from _round_robin([examples[2:], *streams])


def _candidates(review, seeds, limit, packet=None):
    require(type(limit) is int and 1 <= limit <= 48, "Expected 1 to 48 suggestions")
    targets = {}
    for seed in seeds:
        target = {k:seed[k] for k in ("import_root", "module", "function")}
        targets[dump(target)] = target
    if not seeds:
        targets = {dump(t):t for t in _source_targets(review)}
    names = {k:_signature(review, t) for k,t in targets.items()}
    streams = [_mine(review, t, names[k], not seeds) for k,t in targets.items()]
    numbered = list(enumerate(seeds, 1))
    if packet:
        # Changed and unchanged inputs make better controls than failed observations.
        rank = {"changed":0, "same":1, "changed_from_exception":2, "unknown":3}
        numbered.sort(key=lambda pair:rank[packet["rows"][pair[0]-1]["comparison"]])
        streams.insert(0, _midpoints(packet["rows"]))
    for i, seed in numbered:
        target = {k:seed[k] for k in ("import_root", "module", "function")}
        streams.append(_mutate(seed, names[dump(target)], [i], None))
    seen = set(map(dump, seeds))
    out = []
    for call, reason, parents, source in _round_robin(streams):
        try:
            _request(call)
        except ValueError:
            continue
        key = dump(call)
        if key in seen:
            continue
        seen.add(key)
        out.append(dict(id=len(out)+1, call=call, reason=reason, parents=parents, source=source))
        if len(out) == limit:
            break
    return out


def _bundle(review, candidates, **context):
    obj = dict(version="0.21", pin=review.pin, candidates=candidates,
               status="proposed" if candidates else "no_candidates",
               releaseAuthorized=False, **context)
    return dict(obj, proposal=digest(obj))


def suggest(review, request=None, *, limit=18):
    """Propose concrete calls without imports. An optional pinned seed list narrows scope."""
    _fresh(review)
    seeds = []
    if request is not None:
        _fields(request, ("pin", "probes"))
        require(request["pin"] == review.pin, "Stale seed request")
        seeds = request["probes"]
        validate_probes(seeds)
    return _bundle(review, _candidates(review, seeds, limit), seeds=digest(seeds))


def challenge(review, packet, hypothesis, *, limit=18):
    """Plan a second round against a verified measurement and a provisional claim."""
    _fresh(review)
    _verify(review, packet)
    require(type(hypothesis) is str and hypothesis.strip() and len(hypothesis) <= 1000,
            "Give a short provisional hypothesis")
    seeds = [r["call"] for r in packet["rows"]]
    hints = []
    for row in packet["rows"]:
        state = row["comparison"]
        if state == "unknown":
            question = "Can a simpler supported call produce a repeatable observation?"
        elif state == "same":
            question = "Where does this agreement stop? Try the boundary or an old keyword."
        elif state == "changed_from_exception":
            question = "Could this be newly supported input? Check a formerly successful neighbor."
        else:
            question = "Which existing caller depends on the old result? Find the nearest unaffected input."
        hints.append(dict(probe=row["probe"], question=question))
    return _bundle(review, _candidates(review, seeds, limit, packet),
                   hypothesis=hypothesis, measurement=packet["measurement"], questions=hints)


def select_probes(review, proposal, ids):
    """Return a pinned v0.20 request for the host to inspect and optionally approve."""
    _fresh(review)
    require(type(proposal) is dict and proposal.get("pin") == review.pin, "Stale proposal")
    body = {k:v for k,v in proposal.items() if k != "proposal"}
    require(proposal.get("proposal") == digest(body), "Proposal changed")
    candidates = proposal.get("candidates")
    require(type(candidates) is list and type(ids) is list and 1 <= len(ids) <= 6,
            "Select one to six suggestions")
    require(all(type(i) is int and 1 <= i <= len(candidates) for i in ids)
            and len(set(ids)) == len(ids), "Invalid selection")
    probes = []
    for i in ids:
        entry = candidates[i-1]
        require(type(entry) is dict and entry.get("id") == i and "call" in entry, "Invalid candidate")
        probes.append(deepcopy(entry["call"]))
    validate_probes(probes)
    return dict(pin=review.pin, probes=probes)
