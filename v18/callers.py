"""Find likely uses and bounded JSON examples without importing the reviewed code."""
import ast
from collections import defaultdict
from pathlib import Path
import re
import warnings

if __package__:
    from .discover import family, require
    from .runner import _name, _normalize, _encode
else:
    from discover import family, require
    from runner import _name, _normalize, _encode


def _arguments(call):
    """Reject the entire example if any input is dynamic or would change type."""
    remaining = 128

    def literal(node, depth=0):
        nonlocal remaining
        remaining -= 1
        if remaining < 0 or depth > 6:
            raise ValueError
        if isinstance(node, ast.Constant):
            return node.value
        if (isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd))
                and isinstance(node.operand, ast.Constant) and type(node.operand.value) in (int, float)):
            value = node.operand.value
            return -value if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.List):
            return [literal(child, depth + 1) for child in node.elts]
        if isinstance(node, ast.Dict):
            result = {}
            for k, v in zip(node.keys, node.values):
                key = literal(k, depth + 1)
                if type(key) is not str or key in result:
                    raise ValueError
                result[key] = literal(v, depth + 1)
            return result
        raise ValueError

    try:
        args = [literal(arg) for arg in call.args]
        kwargs = {}
        for kw in call.keywords:
            if not _name(kw.arg) or kw.arg in kwargs:
                return {}
            kwargs[kw.arg] = literal(kw.value)
        values = _normalize(dict(args=args, kwargs=kwargs))
        if len(_encode(values)) <= 2048:
            return values
    except ValueError:
        pass
    return {}


def _parse(text):
    # Old Python libraries can have obsolete escape sequences.
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", SyntaxWarning)
        return ast.parse(text)


def _docs(lines, start, end, mention, function):
    for i in range(start, end + 1):
        text = lines[i-1]
        if not mention.search(text):
            continue
        extra, last = {}, i
        if text.lstrip().startswith(">>> ") and len(text) <= 2048:
            try:
                body = _parse(text.lstrip()[4:]).body
            except (ValueError, SyntaxError, RecursionError, OverflowError):
                body = []
            if len(body) == 1 and isinstance(body[0], ast.Expr) and isinstance(body[0].value, ast.Call):
                call = body[0].value
                if ((isinstance(call.func, ast.Name) and call.func.id == function) or
                        (isinstance(call.func, ast.Attribute) and call.func.attr == function)):
                    extra = _arguments(call)
                    if i < end and lines[i].strip() and not lines[i].lstrip().startswith((">>>", '"""', "'''")):
                        last += 1
        yield "docs", i, last, extra


def _python_hits(tree, function, is_test, lines, mention):
    # File-level name matches are leads. Local shadowing and runtime dispatch are ambiguous.
    names = {function}
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            names.update(a.asname for a in node.names if a.name == function and a.asname)

    stack = [(tree, None)]
    while stack:
        node, assertion = stack.pop()
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name == function:
            yield "definition", node.lineno, node.lineno, {}
        if (isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant)
                and type(node.value.value) is str):
            yield from _docs(lines, node.lineno, node.end_lineno, mention, function)
        if isinstance(node, ast.Assert):
            assertion = node
        if isinstance(node, ast.Call):
            fn = node.func
            if ((isinstance(fn, ast.Name) and fn.id in names) or
                    (isinstance(fn, ast.Attribute) and fn.attr == function)):
                outer = assertion or node
                if outer.end_lineno - outer.lineno >= 80:
                    outer = node
                kind = "test" if assertion or is_test else "caller"
                extra = _arguments(node)
                if assertion:
                    extra["assertion"] = True
                yield kind, outer.lineno, min(outer.lineno + 79, outer.end_lineno), extra
            if isinstance(fn, ast.Attribute) and fn.attr.startswith("assert"):
                assertion = node
        stack.extend((child, assertion) for child in reversed(list(ast.iter_child_nodes(node))))


def callers(review, function, *, limit=20):
    """Look for one bare name. Return source ranges and optional literal args/kwargs.

    Matches include same-named methods and from-import aliases. The caller must
    confirm module identity, input validity and trust before using an example.
    """
    require(_name(function) and len(function) <= 128, "Expected one Python function name")
    require(type(limit) is int and 1 <= limit <= 50, "Expected a limit from 1 to 50")
    mention = re.compile(r"\b" + re.escape(function) + r"\b")
    # Keep a bounded sample per bucket so a long test file cannot hide a production caller.
    buckets = defaultdict(list)
    unparsed = []
    total = 0
    for side, tree in review.trees.items():
        for path, lines in sorted(tree.files.items()):
            if side == "after" and tree.hashes[path] == review.trees["before"].hashes.get(path):
                continue
            ext = Path(path).suffix.lower()
            if ext in (".py", ".pyi"):
                if not any(function in line for line in lines):
                    continue
                try:
                    source = _parse("\n".join(lines))
                except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
                    unparsed.append(dict(side=side, path=path))
                    continue
                matches = _python_hits(source, function, family(path) == "test", lines, mention)
            else:
                matches = _docs(lines, 1, len(lines), mention, function)
            for kind, start, end, extra in matches:
                total += 1
                priority = (0 if extra.get("assertion") else 1) + (0 if "args" in extra else 2)
                group = buckets[kind, priority, path in review.paths, side == "after"]
                if len(group) < limit:
                    text = "\n".join(line[:400] for line in lines[start-1:end])[:400]
                    group.append(dict(side=side, path=path, start=start, end=end,
                                      kind=kind, text=text, **extra))

    by_kind = defaultdict(list)
    for key in sorted(buckets):
        by_kind[key[0]].extend(buckets[key])
    hits = []
    for i in range(limit):
        for kind in ("test", "caller", "docs", "definition"):
            if len(by_kind[kind]) > i and len(hits) < limit:
                hits.append(by_kind[kind][i])
    return dict(function=function, pin=review.pin, hits=hits, total=total,
                truncated=total > len(hits), unparsed=unparsed[:limit], unparsed_count=len(unparsed))
