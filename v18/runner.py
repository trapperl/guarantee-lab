"""Bounded observations for explicitly trusted Python checkouts and calls.

Each call imports and executes project code. Process isolation, a temporary
working directory and size limits do not provide a sandbox.
"""
import ast
from collections.abc import Iterator
from functools import lru_cache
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
MAX_FRAMES = 12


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


def _encode(value, *, sort_keys=False):
    data = json.dumps(value, allow_nan=False, ensure_ascii=False, sort_keys=sort_keys,
                      separators=(",", ":")).encode()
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


def _module_error(source, name):
    target = source
    for component in name.split("."):
        target = target / component
        if target.is_symlink() or (target / "__init__.py").is_symlink():
            return "Linked modules are unsupported"
    file = target.with_suffix(".py")
    if file.is_symlink() or not (_local(file, source) or _local(target / "__init__.py", source)):
        return "No local Python module"


def _local_function(module, name, source):
    func = vars(module).get(name)
    if (_local(getattr(module, "__file__", None), source) and inspect.isfunction(func)
            and _local(func.__code__.co_filename, source)):
        return func


def _unknown_trace():
    return dict(status="unknown", hits=0, matched=0, frames=[])


def _check_declaration(source, module, name, func):
    """Reject replacements or changed defaults before using runtime arguments.

    Follow only explicit re-exports. Reading syntax avoids importing the target
    a second time or guessing when Python builds an API dynamically.
    """
    for _ in range(16):
        if _module_error(source, module):
            break
        base = source.joinpath(*module.split("."))
        package = base / "__init__.py"
        path = package if package.is_file() else base.with_suffix(".py")
        if path.stat().st_size > 1024**2:
            break
        nodes = ast.parse(path.read_bytes()).body
        definitions = [n for n in nodes if isinstance(n, ast.FunctionDef) and n.name == name]
        exports = [(n, item) for n in nodes if isinstance(n, ast.ImportFrom)
                   for item in n.names if (item.asname or item.name) == name]
        if len(definitions) + len(exports) != 1:
            break
        if exports:
            node, item = exports[0]
            parts = module.split(".") if path == package else module.split(".")[:-1]
            if node.level > len(parts):
                break
            prefix = parts[:len(parts)+1-node.level] if node.level else []
            module = ".".join(prefix + ([node.module] if node.module else []))
            name = item.name
            if not module or not all(map(_name, module.split("."))):
                break
            continue
        definition = definitions[0]
        code = func.__code__
        if (definition.decorator_list or Path(code.co_filename).resolve() != path.resolve()
                or code.co_firstlineno != definition.lineno or code.co_name != name
                or func.__globals__ is not vars(sys.modules[module])):
            break
        args = definition.args
        defaults = [ast.literal_eval(x) for x in args.defaults]
        kwdefaults = {a.arg:ast.literal_eval(x) for a,x in zip(args.kwonlyargs, args.kw_defaults)
                      if x is not None}
        declared = _normalize([defaults, kwdefaults])
        actual = _normalize([list(func.__defaults__ or ()), func.__kwdefaults__ or {}])
        if _encode(declared, sort_keys=True) == _encode(actual, sort_keys=True):
            return
        break
    raise Invalid("Unverifiable target declaration")


class _Trace:
    """Watch Python function entries during one call, including iterator consumption."""

    def __init__(self, root, target):
        self.root = root
        self.source = root / target["import_root"]
        self.target = target
        self.func = None
        self.unresolved = {}
        self.hits = self.matched = 0
        self.frames = []
        self.failed = self.unsupported = False
        self.active = False

    def _resolve(self):
        # A caller can import the target lazily. Never import anything for the trace.
        module = sys.modules.get(self.target["module"])
        if module is None:
            return
        if type(module) is not type(sys):  # Accessing a lazy module can trigger an import.
            raise Invalid("Unsupported module")
        if self.target["function"] not in vars(module):
            return
        func = _local_function(module, self.target["function"], self.source)
        if (func is None or _module_error(self.source, self.target["module"])
                or func.__code__ is self.caller or func.__code__.co_flags & inspect.CO_NESTED
                or hasattr(func, "__signature__") or hasattr(func, "__wrapped__")):
            # In particular, distinct closures can share a wrapper's code object.
            raise Invalid("Unverifiable target")
        _check_declaration(self.source, self.target["module"], self.target["function"], func)
        signature = inspect.signature(func, follow_wrapped=False)
        bound = signature.bind(*self.target["args"], **self.target["kwargs"])
        bound.apply_defaults()
        self.params = signature.parameters
        self.expected = self._inputs(bound.arguments)
        self.func = func
        self.code = func.__code__
        if id(self.code) in self.unresolved:
            # The implementation ran before its re-export was available.
            raise Invalid("Target resolved too late")

    def _inputs(self, values):
        # Only *args packs positional inputs into a tuple. Other tuples are
        # unsupported. Canonical JSON distinguishes True, 1 and 1.0 recursively.
        args = {name: list(values[name]) if param.kind == param.VAR_POSITIONAL else values[name]
                for name, param in self.params.items()}
        return _encode(_normalize(args), sort_keys=True)

    @lru_cache(maxsize=128)
    def _path(self, filename):
        path = Path(filename).resolve()
        if path.is_relative_to(self.source) and path.is_file():
            return path.relative_to(self.root).as_posix()

    def _chain(self, frame):
        frames = []
        outer = None
        while frame is not None and frame.f_code is not _observe.__code__:
            code = frame.f_code
            if code.co_name == "<module>":  # A side effect of an import inside the probe.
                return []
            path = self._path(code.co_filename)
            if path is not None and frame.f_globals is not globals():
                if len(frames) >= MAX_FRAMES or not frame.f_lineno:
                    raise Invalid("Unverifiable call stack")
                frames.append(dict(path=path, function=code.co_name, line=frame.f_lineno))
                outer = code
            elif code is self.code:
                raise Invalid("Missing target source")
            frame = frame.f_back
        # Returning an unstarted generator can detach its body from the caller.
        if frame is None or outer is not self.caller or len(frames) < 2:
            raise Invalid("Unverifiable call stack")
        return frames[::-1]

    def _entry(self, code, offset):
        if self.failed:
            return
        try:
            if self.func is None:
                self._resolve()
                if self.func is None:
                    self.unresolved[id(code)] = code  # Keep the identity alive until resolution.
                    if len(self.unresolved) > MAX_NODES:
                        self.failed = True
                    return
            if code is not self.code:
                return
            frame = sys._getframe(1)
            if frame.f_code is not code or frame.f_globals is not self.func.__globals__:
                raise Invalid("Unverifiable target frame")
            chain = self._chain(frame)
            if not chain:
                return
            self.hits += 1
            try:
                match = self._inputs(frame.f_locals) == self.expected
            except (Invalid, UnicodeEncodeError):
                self.unsupported = True
                return
            if not self.frames or (match and not self.matched):
                self.frames = chain
            self.matched += int(match)
        except Exception:
            # A failed trace must not raise into the observed program.
            self.failed = True

    def start(self, caller):
        self.caller = caller.__code__
        try:
            self._resolve()
            # PY_START fires once per frame. Generator resumes are separate events.
            monitor = sys.monitoring
            tool = monitor.PROFILER_ID
            monitor.use_tool_id(tool, "guarantee-lab")
            monitor.register_callback(tool, monitor.events.PY_START, self._entry)
            monitor.set_events(tool, monitor.events.PY_START)
            self.active = True
        except Exception:
            self.failed = True

    def stop(self):
        if not self.active:
            return
        try:
            monitor = sys.monitoring
            tool = monitor.PROFILER_ID
            if monitor.get_events(tool) != monitor.events.PY_START:
                self.failed = True
            monitor.set_events(tool, 0)
            callback = monitor.register_callback(tool, monitor.events.PY_START, None)
            monitor.free_tool_id(tool)
            if callback != self._entry:
                self.failed = True
            if self.func is not None:
                _check_declaration(self.source, self.target["module"], self.target["function"], self.func)
                module = sys.modules[self.target["module"]]
                if (vars(module).get(self.target["function"]) is not self.func
                        or self.func.__code__ is not self.code):
                    self.failed = True
        except Exception:
            self.failed = True

    def report(self):
        if self.failed or self.func is None or (self.unsupported and not self.matched):
            return _unknown_trace()
        status = "matched" if self.matched else "other_input" if self.hits else "not_reached"
        return dict(status=status, hits=self.hits, matched=self.matched, frames=self.frames)


def _observe(root, probe, trace=None):
    source = root
    for component in Path(probe["import_root"]).parts:
        source = source / component
        if source.is_symlink() or not source.is_dir():
            return _unknown("Invalid source root")
    error = _module_error(source, probe["module"])
    if error:
        return _unknown(error)
    sys.path.insert(0, str(source))
    module = importlib.import_module(probe["module"])
    func = _local_function(module, probe["function"], source)
    if func is None:
        return _unknown("Expected a Python function implemented in the checkout")
    args, kwargs = probe["args"], probe["kwargs"]
    # Binding is observable behavior. A previously valid keyword can disappear.
    if trace is not None:
        trace.start(func)
    try:
        value = _normalize(func(*args, **kwargs), result=True)
    except (Invalid, UnicodeEncodeError, ImportError, MemoryError, RecursionError):
        return _unknown("Unsupported result or runtime dependency")
    except Exception as error:
        return {"kind": "raise", "type": type(error).__name__}
    finally:
        if trace is not None:
            trace.stop()
    return {"kind": "return", "value": value}


def _trace_request(probe, target):
    _request(probe)
    _request(target)
    if probe["import_root"] != target["import_root"]:
        raise Invalid("Calls must share one import root")
    return _encode(dict(probe=probe, target=target))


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
            request = json.loads(sys.stdin.buffer.read(MAX_BYTES + 1))
            if sys.argv[1] == "--trace":
                probe, target = request["probe"], request["target"]
                _trace_request(probe, target)
                trace = _Trace(root, target)
                observation = _observe(root, probe, trace)
                record = _encode(dict(observation=observation, trace=trace.report()))
            else:
                _request(request)
                record = _encode(_observe(root, request))
        except Invalid as error:
            record = _encode(_unknown(str(error)))
        except Exception:
            record = _encode(_unknown("Import or observation failed"))
        reply.write(record)


def _run(root, probe, *, traced=False, target=None):
    try:
        request = _trace_request(probe, target) if traced else _request(probe)
        checkout = Path(root).resolve(strict=True)
        command = [sys.executable, "-I", "-B", "-S", str(Path(__file__).resolve()),
                   "--trace" if traced else "--worker", str(checkout)]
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


def run_probe(root: Path, probe: dict) -> dict:
    """Call a public local function in a fresh process. Trust is the host's decision."""
    return _run(root, probe)


def run_traced(root: Path, probe: dict, target: dict) -> dict:
    """Execute one trusted caller and check for the target's bound inputs at entry."""
    result = _run(root, probe, traced=True, target=target)
    if "trace" not in result:
        return dict(observation=result, trace=_unknown_trace())
    return result


if __name__ == "__main__" and len(sys.argv) == 3 and sys.argv[1] in ("--worker", "--trace"):
    _worker()
