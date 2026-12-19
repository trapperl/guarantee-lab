"""Trace possible calls between top-level Python functions in two pinned trees."""
import ast
from collections import defaultdict, deque
from copy import deepcopy
from pathlib import PurePosixPath

if __package__:
    from .callers import _parse
    from .discover import family, require
    from .discovery import _round_robin
    from .effects import _fresh
    from .runner import _name, _request
else:
    from callers import _parse
    from discover import family, require
    from discovery import _round_robin
    from effects import _fresh
    from runner import _name, _request


_INDEX_LIMIT = 100_000  # Per side, counting function definitions, imports and call sites.
_MAX_SYMBOL = 513  # A bounded module name, a dot and a bounded function name.
_SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)


def _modules(tree, root):
    modules = {}
    for path in sorted(tree.files):
        file = PurePosixPath(path)
        if (file.suffix != ".py" or not file.is_relative_to(root) or family(path) == "test"
                or file.name in ("test.py", "tests.py", "conftest.py")):
            continue
        parts = file.relative_to(root).with_suffix("").parts
        package = file.name == "__init__.py"
        if package:
            parts = parts[:-1]
        module = ".".join(parts)
        if parts and len(module) <= 256 and all(map(_name, parts)):
            # A regular package takes precedence over a module of the same name.
            if package or module not in modules:
                modules[module] = (path, module if package else module.rpartition(".")[0])
    return modules


def _scope(body):
    """Walk executable statements without attributing nested definitions to their parent."""
    pending = list(reversed(body))
    while pending:
        node = pending.pop()
        yield node
        if not isinstance(node, _SCOPES):
            pending.extend(reversed(list(ast.iter_child_nodes(node))))


def _imports(node, package):
    if isinstance(node, ast.Import):
        for item in node.names:
            head = item.name.split(".")[0]
            yield item.asname or head, item.name if item.asname else head
        return
    base = node.module or ""
    if node.level:
        parts = package.split(".") if package else []
        if node.level > len(parts):
            return
        base = ".".join(parts[:len(parts) + 1 - node.level] + ([base] if base else []))
    for item in node.names:
        if item.name != "*":
            yield item.asname or item.name, base + "." + item.name


def _bindings(body, package, module=None):
    """Keep explicit imports and module functions. Other bindings mask outer names."""
    names = {}
    direct = set(body)
    for node in _scope(body):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            for name, symbol in _imports(node, package):
                names[name] = symbol if node in direct and len(symbol) <= _MAX_SYMBOL else None
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            if module and node in direct and isinstance(node, ast.FunctionDef) and len(node.name) <= 256:
                names[node.name] = module + "." + node.name
            else:
                names[node.name] = None
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            names[node.id] = None
        elif isinstance(node, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) and node.name:
            names[node.name] = None
    return names


def _calls(function, package, globals_):
    local = _bindings(function.body, package)
    for arg in ast.iter_child_nodes(function.args):
        if isinstance(arg, ast.arg):
            local[arg.arg] = None
    for call in _scope(function.body):
        if not isinstance(call, ast.Call):
            continue
        node, attrs = call.func, []
        while isinstance(node, ast.Attribute):
            attrs.append(node.attr)
            node = node.value
        if isinstance(node, ast.Name):
            head = local.get(node.id, globals_.get(node.id))
            if head:
                symbol = ".".join([head, *reversed(attrs)])
                if len(symbol) <= _MAX_SYMBOL:
                    yield symbol, call.lineno, call.end_lineno


def _resolve(symbol, definitions, aliases):
    """Follow explicit re-exports, including module aliases, with bounded indirection."""
    for _ in range(16):
        if symbol in definitions:
            return symbol
        prefix = symbol
        while prefix and prefix not in aliases:
            prefix = prefix.rpartition(".")[0]
        if not prefix:
            break
        symbol = aliases[prefix] + symbol[len(prefix):]
        if len(symbol) > _MAX_SYMBOL:
            break
    return None


def _records(tree, side, root, unparsed):
    """Release each parsed module before building the reverse index."""
    for module, (path, package) in _modules(tree, root).items():
        try:
            body = _parse("\n".join(tree.files[path])).body
        except (SyntaxError, ValueError, RecursionError, OverflowError, MemoryError):
            unparsed.append(dict(side=side, path=path))
            continue
        names = _bindings(body, package, module)
        for name, symbol in names.items():
            if symbol and len(name) <= 256 and symbol != module + "." + name:
                yield "alias", module + "." + name, symbol
        functions = {node.name: node for node in body if isinstance(node, ast.FunctionDef)}
        for name, function in functions.items():
            caller = names[name]
            if caller != module + "." + name:
                continue
            yield "definition", caller, path
            for symbol, start, end in _calls(function, package, names):
                yield "call", caller, symbol, start, end


def _graph(tree, side, target, unparsed):
    definitions, aliases, calls = {}, {}, []
    capped = False
    for i, record in enumerate(_records(tree, side, target["import_root"], unparsed)):
        if i == _INDEX_LIMIT:
            capped = True
            break
        match record:
            case "definition", name, path:
                definitions[name] = path
            case "alias", name, symbol:
                aliases[name] = symbol
            case "call", caller, symbol, start, end:
                calls.append((caller, symbol, start, end))

    reverse = defaultdict(list)
    for caller, symbol, start, end in calls:
        callee = _resolve(symbol, definitions, aliases)
        if callee:
            reverse[callee].append((caller, definitions[caller], start, end))
    goal = _resolve(target["module"] + "." + target["function"], definitions, aliases)
    return goal, reverse, capped


def _paths(tree, side, root, goal, reverse, depth):
    """Breadth-first traversal visits each function at most once, including in cycles."""
    seen = {goal}
    queue = deque([(goal, [])])
    while queue:
        callee, suffix = queue.popleft()
        for caller, path, start, last in reverse.get(callee, ()):
            if caller in seen:
                continue
            seen.add(caller)
            end = min(last, start + 79)
            lines = tree.files[path][start-1:end]
            text = "\n".join(line[:401] for line in lines)
            edge = dict(side=side, path=path, start=start, end=end, caller=caller, callee=callee,
                        text=text[:400], clipped=end < last or len(text) > 400)
            edges = [edge, *suffix]
            module, _, function = caller.rpartition(".")
            if _name(function) and not function.startswith(("_", "test_")):
                entry = dict(import_root=root, module=module, function=function)
                yield dict(side=side, entry=entry, edges=deepcopy(edges))
            if len(edges) < depth:
                queue.append((caller, edges))


def trace_callers(review, target, *, depth=3, limit=20):
    """Return one shortest static path per public caller per side, excluding the target.

    A full validated probe identifies the target. Its arguments are preserved but
    never evaluated or used to infer reachability. Each edge cites a call site
    in outer-to-inner order, with a preview and fully qualified function names.
    Both trees are scanned independently even for unchanged files. Tests, methods,
    dynamic dispatch and nested functions are outside this approximation. Missing
    paths do not establish that no caller depends on the target.
    """
    _request(target)
    require(type(depth) is int and 1 <= depth <= 5, "Expected a depth from 1 to 5")
    require(type(limit) is int and 1 <= limit <= 50, "Expected a limit from 1 to 50")
    _fresh(review)
    streams, unparsed, resolved = [], [], {}
    truncated = False
    for side, tree in review.trees.items():
        goal, reverse, capped = _graph(tree, side, target, unparsed)
        resolved[side] = goal
        truncated |= capped
        streams.append(_paths(tree, side, target["import_root"], goal, reverse, depth))
    paths = []
    for path in _round_robin(streams):
        if len(paths) == limit:
            truncated = True
            break
        paths.append(dict(id=len(paths)+1, **path))
    return dict(version="0.23", pin=review.pin, target=deepcopy(target), depth=depth, limit=limit,
                resolved=resolved, paths=paths, truncated=truncated, unparsed=unparsed[:limit],
                unparsed_count=len(unparsed), releaseAuthorized=False)
