"""Find citable source leads for measured changes without importing either tree."""
import ast
from bisect import bisect_right
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import PurePosixPath
import re

if __package__:
    from .callers import _docs, _parse, _python_hits
    from .discover import dump, family, require
    from .discovery import _round_robin
    from .effects import _fresh, _verify
else:
    from callers import _docs, _parse, _python_hits
    from discover import dump, family, require
    from discovery import _round_robin
    from effects import _fresh, _verify


# Alternate between evidence of prior use and evidence about the edit. Keep
# separate slots so many matching tests cannot crowd out a caller or a manual.
_ORDER = (("test", "before"), ("caller", "before"), ("docs", "before"),
          ("change", "after"), ("definition", "before"), ("docs", "after"),
          ("test", "after"), ("definition", "after"), ("change", "before"),
          ("caller", "after"))


def _ranges(old, new):
    """Return one-based, inclusive ranges for each side, including equal blocks."""
    if old is None:
        return [], [(1, len(new), "added")]
    if new is None:
        return [(1, len(old), "removed")], []
    if old == new:
        return [(1, len(old), "unchanged")], []
    if max(len(old), len(new)) > 20000:
        return [(1, len(old), "uncompared")], [(1, len(new), "uncompared")]
    before, after = [], []
    status = dict(equal="unchanged", replace="edited", insert="added", delete="removed")
    for op, i, j, k, m in SequenceMatcher(None, old, new).get_opcodes():
        if i < j:
            before.append((i+1, j, status[op]))
        if k < m:
            after.append((k+1, m, status[op]))
    return before, after


def _excerpt(lines, start, end, context):
    """Keep the match in view. Expand around it only while the preview fits."""
    stop = min(start+9, end)
    text = "\n".join(s[:261] for s in lines[start-1:stop])
    if len(text) > 260 or stop != end:
        return start, stop, text[:260], True
    for _ in range(context):
        if end < len(lines) and len(text) + len(lines[end]) < 260:
            text += "\n" + lines[end]
            end += 1
        if start > 1 and len(text) + len(lines[start-2]) < 260:
            text = lines[start-2] + "\n" + text
            start -= 1
    return start, end, text, False


def _header_end(node):
    """Include a multiline signature and its leading docstring, if present."""
    first = node.body[0]
    if (isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant)
            and isinstance(first.value.value, str)):
        return first.end_lineno
    return max(node.lineno, first.lineno-1)


def _matches(path, lines, function, mention, ranges, target):
    """Yield candidate spans, with metadata for ranking and comparing literals."""
    if not path.lower().endswith((".py", ".pyi")):
        yield from _docs(lines, 1, len(lines), mention, function)
        return
    try:
        source = _parse("\n".join(lines))
    except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
        yield "unparsed", 0, 0, {}
        return
    definitions = {node.lineno: node for node in source.body
                   if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                   and node.name == function}
    for kind, start, end, extra in _python_hits(source, function, family(path) == "test", lines, mention):
        if kind == "definition":
            if start not in definitions:
                continue
            end = _header_end(definitions[start])
            extra["module"] = target
        yield kind, start, end, extra

    # A changed helper elsewhere in the same module can affect an unchanged
    # public function. Prefer hunks inside the function when both are available.
    if target or definitions:
        starts = sorted(definitions)
        for start, end, status in ranges:
            if status in ("unchanged", "uncompared"):
                continue
            idx = bisect_right(starts, end) - 1
            inside = idx >= 0 and definitions[starts[idx]].end_lineno >= start
            if inside:
                start = max(start, starts[idx])
                end = min(end, definitions[starts[idx]].end_lineno)
            while start <= end and not lines[start-1].strip():
                start += 1
            if start <= end:
                yield "change", start, end, dict(module=target, inside=inside)


def _manuals(review, function):
    """Match intent words in manuals that never mention the Python entry point."""
    ignore = {"this", "that", "when", "with", "from", "into", "than", "only", "without", "code",
              "support", "change", "make", "allow", "update", "improve", "handle", "return"}
    def words(s):
        return set(re.findall(r"[a-z]{4,}", s.casefold())) - ignore
    terms = words(review.intent) | words(function)
    if not terms:
        return
    before, after = (review.trees[s].files for s in ("before", "after"))
    for path in sorted(before.keys() | after.keys()):
        if not path.lower().endswith((".rst", ".md", ".txt")) or family(path) != "docs":
            continue
        old, new = before.get(path), after.get(path)
        for side, lines, spans in zip(("before", "after"), (old, new), _ranges(old, new)):
            if not lines or not spans:
                continue
            starts = [r[0] for r in spans]
            best = None
            for i, line in enumerate(lines, 1):
                if not line.strip() or function in line or not terms.intersection(words(line)):
                    continue
                a,b,text,clipped = _excerpt(lines, i, i, 2)
                hits = sorted(terms.intersection(words(text)))
                if not hits:
                    continue
                _,stop,status = spans[bisect_right(starts, a)-1]
                if b > stop:
                    status = "edited"
                if side == "after" and status == "unchanged":
                    continue
                score = (len(hits), len(terms.intersection(words(line))), status != "unchanged",
                         len(line) > 30)
                if best is None or score > best[0]:
                    lead = dict(side=side, path=path, start=a, end=b, kind="docs", status=status,
                                text=text, match="terms", terms=hits[:8])
                    if clipped:
                        lead["clipped"] = True
                    best = score, lead
            if best:
                yield best[1], {}


def _scan(review, call):
    """Scan a target once, even when several changed probes use it."""
    function = call["function"]
    yield from _manuals(review, function)
    mention = re.compile(r"\b" + re.escape(function) + r"\b")
    base = str(PurePosixPath(call["import_root"]) / call["module"].replace(".", "/"))
    targets = {base + suffix for suffix in (".py", ".pyi", "/__init__.py", "/__init__.pyi")}
    before, after = (review.trees[s].files for s in ("before", "after"))
    for path in sorted(before.keys() | after.keys()):
        old, new = before.get(path), after.get(path)
        target = path in targets
        if not target and not any(function in s for lines in (old, new) if lines for s in lines):
            continue
        for side, lines, ranges in zip(("before", "after"), (old, new), _ranges(old, new)):
            if not lines or not ranges:
                continue
            offsets = [r[0] for r in ranges]
            for kind, start, end, extra in _matches(path, lines, function, mention, ranges, target):
                if kind == "unparsed":
                    yield None, {}
                    continue
                context = {"definition": 0, "change": 1}.get(kind, 2)
                a, b, text, clipped = _excerpt(lines, start, end, context)
                _, stop, status = ranges[bisect_right(offsets, a)-1]
                if b > stop:
                    status = "edited"
                if side == "after" and status == "unchanged":
                    continue
                match = "module" if extra.get("module") else "name-only"
                lead = dict(side=side, path=path, start=a, end=b, kind=kind, text=text,
                            status=status, match=match)
                if clipped:
                    lead["clipped"] = True
                yield lead, extra


def _rank(lead, extra, inputs, wanted):
    """Rank within one kind and side. Matching literal inputs outrank other calls."""
    kind, status = lead["kind"], lead["status"]
    if inputs is not None:
        lead = dict(lead, inputs="same" if inputs == wanted else "other")
    elif kind in ("test", "caller"):
        lead = dict(lead, inputs="dynamic")
    # For old uses prefer surviving examples. For docs show edited language first.
    prefer_edit = kind == "docs"
    rank = (-len(lead.get("terms", [])), lead.get("inputs") != "same", lead["match"] != "module",
            not extra.get("inside"), not extra.get("assertion"),
            inputs is None, (status == "unchanged") == prefer_edit,
            lead["path"], lead["start"], lead["end"])
    return rank, lead


def _items(review, rows, limit):
    wanted = {r["probe"]: dump({k: r["call"][k] for k in ("args", "kwargs")}) for r in rows}
    buckets = {probe: defaultdict(dict) for probe in wanted}
    omitted = set()
    unparsed = 0
    for lead, extra in _scan(review, rows[0]["call"]):
        if lead is None:
            unparsed += 1
            continue
        key = lead["path"], lead["start"], lead["end"]
        inputs = dump(dict(args=extra["args"], kwargs=extra["kwargs"])) if "args" in extra else None
        for probe, values in wanted.items():
            bucket = buckets[probe][lead["kind"], lead["side"]]
            rank, candidate = _rank(lead, extra, inputs, values)
            if key not in bucket or rank < bucket[key][0]:
                bucket[key] = rank, candidate
            if len(bucket) > limit:
                del bucket[max(bucket, key=lambda k: bucket[k][0])]
                omitted.add(probe)

    for probe, groups in buckets.items():
        ranked = [[entry for _, entry in sorted(groups[group].values())] for group in _ORDER]
        leads = list(_round_robin(ranked))
        yield dict(probe=probe, leads=leads[:limit], truncated=probe in omitted or len(leads) > limit,
                   unparsed_count=unparsed)


def contracts(review, packet, *, limit=12):
    """Collect bounded leads for each changed probe in a verified measurement.

    Use side/path/start/end with Review.excerpt for the full source. Status
    compares each displayed range, with identical passages shown on the before
    side. An inputs match compares literal JSON args and kwargs, without binding
    defaults or resolving aliases. Name and topic matches can be unrelated. Neither
    the presence nor absence of a lead establishes a compatibility obligation.
    """
    require(type(limit) is int and 1 <= limit <= 24, "Expected a limit from 1 to 24")
    _fresh(review)
    _verify(review, packet)
    groups = defaultdict(list)
    for row in packet["rows"]:
        if row["probe"] in packet["required"]:
            groups[tuple(row["call"][k] for k in ("import_root", "module", "function"))].append(row)
    items = [item for rows in groups.values() for item in _items(review, rows, limit)]
    return dict(version="0.22", pin=review.pin, measurement=packet["measurement"],
                releaseAuthorized=False, items=sorted(items, key=lambda i: i["probe"]))
