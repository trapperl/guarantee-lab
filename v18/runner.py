"""Bounded observations for explicitly trusted Python checkouts and calls.

Each call imports and executes project code. Process isolation, a temporary
working directory and size limits do not provide a sandbox.
"""
from collections.abc import Iterator
import importlib
import inspect
import json
import keyword
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile

TIMEOUT = 3
MAX_BYTES = 32 * 1024
MAX_NODES = 1024
MAX_DEPTH = 12


class Invalid(ValueError):
    pass


def _unknown(reason):
    return {"kind": "unknown", "reason": reason}


def _normalize(value, *, result=False):
    """Only JSON types on input. Realize bounded iterators and tuples on output."""
    remaining = MAX_NODES

    def walk(item, depth):
        nonlocal remaining
        remaining -= 1
        if remaining < 0 or depth > MAX_DEPTH:
            raise Invalid("Value exceeds structural limits")
        if item is None or type(item) is bool:
            return item
        if type(item) is int and item.bit_length() <= 256:
            return item
        if type(item) is float and math.isfinite(item):
            return item
        if type(item) is str and len(item) <= MAX_BYTES:
            item.encode("utf-8")
            return item
        if type(item) is dict:
            out = {}
            for key, child in item.items():
                if type(key) is not str:
                    raise Invalid("Object keys must be strings")
                out[walk(key, depth+1)] = walk(child, depth+1)
            return out
        if type(item) is list or (result and (type(item) is tuple or isinstance(item, Iterator))):
            return [walk(child, depth+1) for child in item]
        raise Invalid("Unsupported or oversized value")

    return walk(value, 0)


def _encode(value):
    data = json.dumps(value, allow_nan=False, ensure_ascii=False, separators=(",", ":")).encode()
    if len(data) > MAX_BYTES:
        raise Invalid("Message exceeds 32 KiB")
    return data


def _name(s):
    return type(s) is str and s.isascii() and s.isidentifier() and not keyword.iskeyword(s)


def _request(probe):
    if type(probe) is not dict or set(probe) != {"import_root", "module", "function", "args", "kwargs"}:
        raise Invalid("Expected import_root, module, function, args and kwargs")
    folder = probe["import_root"]
    if (type(folder) is not str or len(folder) > 256
            or (folder != "." and not all(map(_name, folder.split("/"))))):
        raise Invalid("Expected . or a relative source folder such as src/pkg")
    mod, func = probe["module"], probe["function"]
    if (type(mod) is not str or len(mod) > 256 or not all(map(_name, mod.split(".")))
            or not _name(func) or func.startswith("_")):
        raise Invalid("Expected module and public function names")
    if (type(probe["args"]) is not list or type(probe["kwargs"]) is not dict
            or not all(map(_name, probe["kwargs"]))):
        raise Invalid("Invalid arguments")
    return _encode(_normalize(probe))


def _local(path, root):
    return bool(path) and Path(path).is_file() and Path(path).resolve().is_relative_to(root)


def _observe(root, probe):
    source = root
    for component in Path(probe["import_root"]).parts:
        source = source / component
        if source.is_symlink() or not source.is_dir():
            return _unknown("Invalid source root")
    target = source
    for component in probe["module"].split("."):
        target = target / component
        if target.is_symlink() or (target / "__init__.py").is_symlink():
            return _unknown("Linked modules are unsupported")
    file = target.with_suffix(".py")
    if file.is_symlink() or not (_local(file, source) or _local(target / "__init__.py", source)):
        return _unknown("No local Python module")
    sys.path.insert(0, str(source))
    module = importlib.import_module(probe["module"])
    func = vars(module).get(probe["function"])
    if (not _local(getattr(module, "__file__", None), source) or not inspect.isfunction(func)
            or not _local(func.__code__.co_filename, source)):
        return _unknown("Expected a Python function implemented in the checkout")
    args, kwargs = probe["args"], probe["kwargs"]
    # Binding is observable behavior. A previously valid keyword can disappear.
    try:
        value = _normalize(func(*args, **kwargs), result=True)
    except (Invalid, UnicodeEncodeError, ImportError, MemoryError, RecursionError):
        return _unknown("Unsupported result or runtime dependency")
    except Exception as error:
        return {"kind": "raise", "type": type(error).__name__}
    return {"kind": "return", "value": value}


def _worker():
    # Reserve the output pipe for one bounded record. Discard target output.
    with os.fdopen(os.dup(1), "wb") as reply:
        os.dup2(2, 1)
        try:
            if sys.platform.startswith("linux"):
                import resource
                soft, hard = resource.getrlimit(resource.RLIMIT_AS)
                limit = 256 * 1024**2
                if soft == resource.RLIM_INFINITY or soft > limit:
                    resource.setrlimit(resource.RLIMIT_AS, (limit, hard))
            root = Path(sys.argv[2]).resolve(strict=True)
            probe = json.loads(sys.stdin.buffer.read(MAX_BYTES + 1))
            _request(probe)
            record = _encode(_observe(root, probe))
        except Invalid as error:
            record = _encode(_unknown(str(error)))
        except Exception:
            record = _encode(_unknown("Import or observation failed"))
        reply.write(record)


def run_probe(root: Path, probe: dict) -> dict:
    """Call a public local function in a fresh process. Trust is the host's decision."""
    try:
        request = _request(probe)
        checkout = Path(root).resolve(strict=True)
        command = [sys.executable, "-I", "-B", "-S", str(Path(__file__).resolve()),
                   "--worker", str(checkout)]
        with tempfile.TemporaryDirectory() as cwd:
            result = subprocess.run(command, input=request, cwd=cwd, env={},
                                    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                    timeout=TIMEOUT, check=False)
        if result.returncode or not result.stdout or len(result.stdout) > MAX_BYTES:
            return _unknown("Worker produced no valid observation")
        return json.loads(result.stdout)
    except Invalid as error:
        return _unknown(str(error))
    except subprocess.TimeoutExpired:
        return _unknown("Worker timed out")
    except Exception:
        return _unknown("Invalid request, checkout or worker response")


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] == "--worker":
    _worker()
