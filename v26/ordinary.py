"""Plain isolated worker for v0.26. Based on v25/plain.py, with package support.

Only isolate.py launches this module. No host-side execution entry point.
"""
from collections.abc import Iterator
import importlib.util
import json
import keyword
import math
import os
from pathlib import Path
import sys
from types import FunctionType

LIMIT = 32 * 1024


class _Unsupported(ValueError):
    pass


def _json_value(value, *, output=False):
    """Accept small JSON inputs. Also realize tuples and iterators on output."""
    remaining = 1024

    def visit(item, depth):
        nonlocal remaining
        remaining -= 1
        if remaining < 0 or depth > 12:
            raise _Unsupported("Too many or deeply nested values")
        if item is None or type(item) is bool:
            return item
        if type(item) is int and item.bit_length() <= 256:
            return item
        if type(item) is float and math.isfinite(item):
            return item
        if type(item) is str and len(item) <= LIMIT:
            item.encode("utf-8")
            return item
        if type(item) is dict:
            if any(type(key) is not str for key in item):
                raise _Unsupported("Expected string keys")
            return {visit(k, depth + 1): visit(v, depth + 1) for k, v in item.items()}
        if type(item) is list or (output and (type(item) is tuple or isinstance(item, Iterator))):
            return [visit(v, depth + 1) for v in item]
        raise _Unsupported("Unsupported or oversized value")

    return visit(value, 0)


def _encode(value):
    data = json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    if len(data) > LIMIT:
        raise _Unsupported("Message exceeds 32 KiB")
    return data


def _name(name):
    return type(name) is str and name.isascii() and name.isidentifier() and not keyword.iskeyword(name)


def check(call):
    """Validate without loading any snapshot. Return the call or raise ValueError."""
    if type(call) is not dict or call.keys() != {"import_root", "module", "function", "args", "kwargs"}:
        raise ValueError("Expected import_root, module, function, args and kwargs")
    folder = call["import_root"]
    if type(folder) is not str or (folder != "." and not all(map(_name, folder.split("/")))):
        raise ValueError("Unsupported import root")
    module, name = call["module"], call["function"]
    if (type(module) is not str or len(module) > 256 or not all(map(_name, module.split(".")))
            or module in {"test", "tests", "setup", "conf", "conftest"}
            or module.startswith(("test_", "tests_")) or module.endswith(("_test", "_tests"))):
        raise ValueError("Expected an application module name")
    if not _name(name) or name.startswith("_"):
        raise ValueError("Expected a public function name")
    if (type(call["args"]) is not list or type(call["kwargs"]) is not dict
            or not all(map(_name, call["kwargs"]))):
        raise ValueError("Invalid arguments")
    _encode(_json_value(call))
    return call


def _unknown(reason):
    return dict(kind="unknown", reason=reason)


def _observe(folder, call):
    root = folder / call["import_root"]
    name = call["module"]
    base = root.joinpath(*name.split("."))
    expected = base.with_suffix(".py")
    if not expected.is_file():
        expected = base / "__init__.py"
    if expected.resolve() != expected or not expected.is_file():
        return _unknown("Missing or linked module")
    sys.path.insert(0, str(root))
    spec = importlib.util.find_spec(name)
    if spec is None or spec.origin != str(expected):
        return _unknown("Module resolves outside the requested file")
    module = importlib.import_module(name)
    fn = vars(module).get(call["function"])
    if module.__file__ != str(expected) or not isinstance(fn, FunctionType):
        return _unknown("Missing local Python function")
    path = Path(fn.__code__.co_filename).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        return _unknown("Function implemented outside the snapshot")
    try:
        value = fn(*call["args"], **call["kwargs"])
        return dict(kind="return", value=_json_value(value, output=True))
    except (_Unsupported, UnicodeEncodeError, ImportError, MemoryError, RecursionError):
        return _unknown("Unsupported value or runtime dependency")
    except Exception as exc:
        return dict(kind="raise", type=type(exc).__name__)


def _worker():
    # Reserve the reply channel even if the module prints during import.
    with os.fdopen(os.dup(1), "wb") as reply:
        os.dup2(2, 1)
        try:
            if sys.platform.startswith("linux"):
                import resource
                soft, hard = resource.getrlimit(resource.RLIMIT_AS)
                cap = 256 * 1024**2
                if soft == resource.RLIM_INFINITY or soft > cap:
                    resource.setrlimit(resource.RLIMIT_AS, (cap, hard))
            call = check(json.loads(sys.stdin.buffer.read(LIMIT + 1)))
            folder = Path(sys.argv[2]).resolve(strict=True)
            data = _encode(_observe(folder, call))
        except Exception:
            data = _encode(_unknown("Import or observation failed"))
        reply.write(data)


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] == "--worker":
    _worker()
