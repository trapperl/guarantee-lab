"""Interpret a bounded Python decision function as data, without executing its module.

CLI: python3 -I -B v03/python_source.py FUNCTION PARAM1 PARAM2
Read {"source": "...", "indices": [256*a+b, ...]} on stdin. Return JSON only.
"""
import ast
import io
import json
import keyword
import operator
import re
import sys
import tokenize


MAX_SAFE = (1 << 53) - 1  # Exact integers in the receiving JavaScript checker.
MAX_SOURCE = 16_384
MAX_REQUEST = 1_048_576
ARITHMETIC = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
              ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod}
COMPARISONS = {ast.Eq: operator.eq, ast.NotEq: operator.ne,
               ast.Lt: operator.lt, ast.LtE: operator.le,
               ast.Gt: operator.gt, ast.GtE: operator.ge}


def reject(node, reason):
    raise ValueError(f"Line {node.lineno} · {reason}")


def without_docstring(body):
    if (body and isinstance(body[0], ast.Expr)
            and isinstance(body[0].value, ast.Constant)
            and type(body[0].value.value) is str):
        return body[1:]
    return body


def read_function(source, names):
    if not isinstance(source, str) or len(source.encode("utf-8")) > MAX_SOURCE:
        raise ValueError(f"Expected Python text of at most {MAX_SOURCE} UTF-8 bytes.")
    if (len(names) != 3 or not all(isinstance(n, str) and n.isascii() and n.isidentifier()
                                   and not keyword.iskeyword(n) and n not in {"int", "__debug__"}
                                   for n in names)
            or len(set(names)) != 3):
        raise ValueError("Use three distinct ASCII identifiers. The names int and __debug__ are reserved.")
    source = source.replace("\r\n", "\n").replace("\r", "\n")
    for line in source.split("\n", 2)[:2]:
        cookie = re.match(r"^[ \t\f]*#.*?coding[:=][ \t]*([-\w.]+)", line)
        if cookie and cookie[1].lower().replace("_", "-") not in {"utf-8", "utf8"}:
            raise ValueError("Only UTF-8 source is supported.")
    # Bound parser work and avoid Python's silent Unicode identifier normalization.
    for i, tok in enumerate(tokenize.generate_tokens(io.StringIO(source).readline)):
        if i >= 512:
            raise ValueError("Source exceeds the 512-token limit.")
        if tok.type == tokenize.NAME and not tok.string.isascii():
            raise ValueError("Only ASCII identifiers are supported.")
    tree = ast.parse(source, mode="exec")
    if sum(1 for _ in ast.walk(tree)) > 256:
        raise ValueError("Source exceeds the 256-node syntax tree limit.")
    body = without_docstring(tree.body)
    if len(body) != 1 or not isinstance(body[0], ast.FunctionDef):
        raise ValueError("Expected exactly one standalone function and no module statements.")
    fn = body[0]
    args = fn.args
    params = args.posonlyargs + args.args
    if (fn.decorator_list or getattr(fn, "type_params", ()) or args.defaults
            or args.kwonlyargs or args.vararg or args.kwarg):
        reject(fn, "Decorators, type parameters, defaults and extra arguments are unsupported.")
    if [fn.name] + [arg.arg for arg in params] != list(names):
        reject(fn, "Function name and two positional parameters must match in order.")
    for ann in [fn.returns] + [arg.annotation for arg in params]:
        if ann is not None and not (
            (isinstance(ann, ast.Name) and ann.id == "int")
            or (isinstance(ann, ast.Constant) and ann.value == "int")
        ):
            reject(ann, "Only int annotations are supported.")
    return without_docstring(fn.body)


def literal(node):
    """A fixed integer, optionally with one unary sign."""
    sign = 1
    if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
        sign = -1 if isinstance(node.op, ast.USub) else 1
        node = node.operand
    if isinstance(node, ast.Constant) and type(node.value) is int:
        if abs(node.value) > MAX_SAFE:
            reject(node, "Integer literal exceeds the exact JSON integer range.")
        return sign * node.value
    return None


class Interpreter:
    """Build closures only for the explicitly allowed nodes, even in dead branches."""

    def __init__(self, x, y):
        self.variables = {x: lambda a, b: a, y: lambda a, b: b}

    def integer(self, node):
        value = literal(node)
        if value is not None:
            return lambda a, b: value
        if isinstance(node, ast.Name) and node.id in self.variables:
            return self.variables[node.id]
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            operand = self.integer(node.operand)
            return (lambda a, b: -operand(a, b)) if isinstance(node.op, ast.USub) else operand
        if isinstance(node, ast.BinOp) and type(node.op) in ARITHMETIC:
            if isinstance(node.op, (ast.FloorDiv, ast.Mod)) and not literal(node.right):
                reject(node, "Floor division and modulo need a nonzero literal divisor.")
            op = ARITHMETIC[type(node.op)]
            left, right = self.integer(node.left), self.integer(node.right)
            return lambda a, b: op(left(a, b), right(a, b))
        if isinstance(node, ast.IfExp):
            test = self.predicate(node.test)
            yes, no = self.integer(node.body), self.integer(node.orelse)
            return lambda a, b: yes(a, b) if test(a, b) else no(a, b)
        reject(node, "Expected integer expression using only inputs and integer literals.")

    def predicate(self, node):
        if isinstance(node, ast.Compare):
            if any(type(op) not in COMPARISONS for op in node.ops):
                reject(node, "Unsupported comparison.")
            first = self.integer(node.left)
            terms = [(COMPARISONS[type(op)], self.integer(rhs))
                     for op, rhs in zip(node.ops, node.comparators)]

            def compare(a, b):
                previous = first(a, b)
                for op, get in terms:
                    current = get(a, b)
                    if not op(previous, current):
                        return False
                    previous = current
                return True
            return compare
        if isinstance(node, ast.BoolOp):
            combine = all if isinstance(node.op, ast.And) else any
            terms = [self.predicate(term) for term in node.values]
            return lambda a, b: combine(test(a, b) for test in terms)
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            test = self.predicate(node.operand)
            return lambda a, b: not test(a, b)
        if isinstance(node, ast.Constant) and type(node.value) is bool:
            return lambda a, b: node.value
        get = self.integer(node)
        return lambda a, b: bool(get(a, b))

    def statement(self, node):
        if isinstance(node, ast.Return) and node.value is not None:
            get = self.integer(node.value)
            return (lambda a, b: (get(a, b), node.lineno)), True
        if isinstance(node, ast.If):
            test = self.predicate(node.test)
            yes, always_yes = self.block(node.body)
            no, always_no = self.block(node.orelse)
            return (lambda a, b: yes(a, b) if test(a, b) else no(a, b)), always_yes and always_no
        reject(node, "Only if, elif, else and integer returns are supported.")

    def block(self, body):
        steps, always = [], False
        for node in body:
            if always:
                reject(node, "Unexpected code after unconditional return.")
            step, always = self.statement(node)
            steps.append(step)

        def run(a, b):
            for step in steps:
                result = step(a, b)
                if result is not None:
                    return result
            return None
        return run, always


def extract(source, names, indices):
    if not isinstance(indices, list) or len(indices) > 65536:
        raise ValueError("Expected an array of at most 65536 indices.")
    previous = -1
    for index in indices:
        if type(index) is not int or not previous < index <= 65535:
            raise ValueError("Indices must be strictly increasing integers from 0 to 65535.")
        previous = index
    body = read_function(source, names)
    run, always = Interpreter(names[1], names[2]).block(body)
    if not always:
        raise ValueError("Every control path must end in an integer return.")
    values, lines = [], []
    for index in indices:
        a, b = divmod(index, 256)
        value, line = run(a, b)
        if abs(value) > MAX_SAFE:
            raise ValueError(f"Line {line} · Result at ({a}, {b}) exceeds the exact JSON integer range.")
        values.append(value)
        lines.append(line)
    return {"values": values, "lines": lines}


def unique_keys(items):
    result = dict(items)
    if len(result) != len(items):
        raise ValueError("Duplicate JSON field.")
    return result


def main():
    try:
        data = sys.stdin.buffer.read(MAX_REQUEST + 1)
        if len(data) > MAX_REQUEST:
            raise ValueError("Request exceeds 1 MiB.")
        obj = json.loads(data.decode("utf-8"), object_pairs_hook=unique_keys)
        if not isinstance(obj, dict) or set(obj) != {"source", "indices"}:
            raise ValueError("Expected a JSON object containing source and indices.")
        output = extract(obj["source"], sys.argv[1:], obj["indices"])
    except (ValueError, SyntaxError, tokenize.TokenError, RecursionError, OverflowError) as exc:
        print(json.dumps({"error": str(exc)}))
        return 2
    print(json.dumps(output, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
