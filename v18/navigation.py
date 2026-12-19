"""Browse one pinned snapshot at a time without importing project code."""
import ast
from io import StringIO
import tokenize

if __package__:
    from .callers import _parse
    from .discover import family, require
    from .runner import _name
else:
    from callers import _parse
    from discover import family, require
    from runner import _name


class _Page:
    """Count every match, but build previews only inside the requested window."""

    def __init__(self, review, side, query, path, offset, limit):
        require(type(side) is str and side in review.trees, "Unknown revision")
        self.tree = review.trees[side]
        require(path is None or (type(path) is str and path in self.tree.files), "Path outside snapshot")
        require(type(query) is str and len(query) <= 160, "Expected a query of at most 160 characters")
        require(type(offset) is int and offset >= 0, "Expected a nonnegative offset")
        require(type(limit) is int and 1 <= limit <= 50, "Expected a limit from 1 to 50")
        self.paths = [path] if path is not None else sorted(self.tree.files)
        self.changed = set(review.paths)
        self.term = query.casefold()
        self.start, self.stop = offset, offset + limit
        self.total, self.rows = 0, []
        self.info = dict(version="0.24", pin=review.pin, side=side, query=query, path=path,
                         offset=offset, limit=limit, releaseAuthorized=False)

    def match(self, path):
        index = self.total
        self.total += 1
        if self.start <= index < self.stop:
            row = dict(path=path, kind=family(path), changed=path in self.changed)
            self.rows.append(row)
            return row

    def result(self, **extra):
        return dict(self.info, rows=self.rows, total=self.total,
                    next=self.stop if self.stop < self.total else None, **extra)


def files(review, side="after", query="", offset=0, limit=50):
    """List paths containing query, including unchanged files and empty files."""
    page = _Page(review, side, query, None, offset, limit)
    for name in page.paths:
        if page.term in name.casefold() and (row := page.match(name)):
            row.update(lines=len(page.tree.files[name]), sha256=page.tree.hashes[name])
    return page.result()


def grep(review, query, side="after", path=None, offset=0, limit=50):
    """Match literal text ignoring case. Report each line once at its first match."""
    page = _Page(review, side, query, path, offset, limit)
    require(page.term, "Expected a nonempty query")
    for name in page.paths:
        for number, line in enumerate(page.tree.files[name], 1):
            index = line.casefold().find(page.term)
            if index < 0 or not (row := page.match(name)):
                continue
            # Case folding can expand characters, e.g. ß becomes ss.
            if not line.isascii():
                remaining = index
                for index, char in enumerate(line):
                    remaining -= len(char.casefold())
                    if remaining < 0:
                        break
            start = max(0, min(index - 70, len(line) - 300))
            row.update(line=number, column=index+1, text=line[start:start+300], clipped=len(line) > 300)
    return page.result()


_FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef)
_SCOPES = (*_FUNCTIONS, ast.ClassDef)


def _functions(source):
    """Walk statements in source order, retaining class and function scopes."""
    pending = [(source, "")]
    while pending:
        node, scope = pending.pop()
        if isinstance(node, _FUNCTIONS):
            yield node, scope
        if isinstance(node, _SCOPES):
            scope = (scope + "." + node.name if scope else node.name)[:256]
        children = [n for n in ast.iter_child_nodes(node)
                    if isinstance(n, (ast.stmt, ast.ExceptHandler, ast.match_case))]
        pending.extend((child, scope) for child in reversed(children))


def _signature(node, lines):
    """Read a bounded header without evaluating or recursively unparsing expressions."""
    start = node.lineno - 1
    header = lines[start:min(start+80, node.end_lineno)]
    header[0] = header[0].lstrip()
    text = "\n".join(line[:400] for line in header)[:400]
    depth = lambdas = 0
    try:
        for token in tokenize.generate_tokens(StringIO(text).readline):
            # A return annotation may itself be an unparenthesized lambda.
            if token.type == tokenize.NAME and token.string == "lambda" and depth == 0:
                lambdas += 1
            if token.type != tokenize.OP:
                continue
            if token.string == ":" and depth == 0:
                if lambdas:
                    lambdas -= 1
                    continue
                line, column = token.end
                header = text.split("\n", line)[:line]
                header[-1] = header[-1][:column]
                return dict(signature="\n".join(header), clipped=False)
            depth += int(token.string in "([{") - int(token.string in ")]}")
    except (tokenize.TokenError, SyntaxError):
        pass  # The preview ended inside a string, bracketed expression or comment.
    return dict(signature=text, clipped=True)


def _target(path, node):
    """Infer a possible probe address using the same source layouts as suggest."""
    if (not path.endswith(".py") or family(path) != "code" or not isinstance(node, ast.FunctionDef)
            or node.name.startswith("_") or not _name(node.name) or len(node.name) > 256):
        return {}
    parts = path[:-3].split("/")
    root = parts.pop(0) if len(parts) > 1 and parts[0] in ("src", "Lib") else "."
    if parts[-1] == "__init__":
        parts.pop()
    module = ".".join(parts)
    if parts and len(module) <= 256 and all(map(_name, parts)):
        return dict(import_root=root, module=module, function=node.name)
    return {}


def definitions(review, side="after", query="", path=None, offset=0, limit=50):
    """Find Python function names by substring. Probe addresses are static hints."""
    page = _Page(review, side, query, path, offset, limit)
    unparsed = []
    for name in page.paths:
        if not name.lower().endswith((".py", ".pyi")):
            continue
        lines = page.tree.files[name]
        try:
            source = _parse("\n".join(lines))
        except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
            unparsed.append(name)
            continue
        direct = {n.name: n for n in source.body if isinstance(n, _FUNCTIONS)}
        for node, scope in _functions(source):
            if page.term in node.name.casefold() and (row := page.match(name)):
                row.update(name=node.name[:256], scope=scope, line=node.lineno, end=node.end_lineno,
                           **_signature(node, lines))
                if len(node.name) > 256:
                    row["name_clipped"] = True
                if direct.get(node.name) is node:
                    row.update(_target(name, node))
    return page.result(unparsed=unparsed[:limit], unparsed_count=len(unparsed))
