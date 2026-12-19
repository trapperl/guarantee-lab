"""Probe tests on freshly written, synthetic target modules only."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

if __package__:
    from . import runner
else:
    import runner


FIXTURE = """
import os
import itertools
from json import loads

print("noise during import", flush=True)
def pair(x, *, y=2):
    print("noise during execution")
    return x, y

def count(n):
    return itertools.islice(itertools.count(), n)

def nested():
    return itertools.pairwise([1, 2, 3])

def explode():
    raise ValueError("do not echo")

def later():
    yield 0
    raise KeyError("do not echo")

def unsupported():
    return {1, 2}

def huge():
    return ["x" * 4096] * 20

def infinite():
    return itertools.count()

def nonfinite():
    return float("nan")

def wait():
    import time
    time.sleep(30)

def isolated():
    return os.getenv("PARENT_ONLY"), os.getcwd()
"""


class RunnerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        package = self.root / "src" / "example"
        package.mkdir(parents=True)
        (package / "__init__.py").write_text("from .data import pair")
        (package / "data.py").write_text(FIXTURE)
        (self.root / "noimport.py").write_text("raise RuntimeError('cannot load')")

    def probe(self, function, **overrides):
        request = dict(module="example.data", function=function, args=[], kwargs={}, import_root="src")
        request.update(overrides)
        return runner.run_probe(self.root, request)

    def test_arguments_local_reexports_noise_and_json(self):
        for module in ("example.data", "example"):
            result = self.probe("pair", module=module, args=[{"k": [False, None]}], kwargs={"y": "é"})
            self.assertEqual(result, {"kind": "return", "value": [{"k": [False, None]}, "é"]})

    def test_import_from_nested_folder_without_package_setup(self):
        (self.root / "src/example/__init__.py").write_text("raise RuntimeError('build required')")
        result = self.probe("pair", module="data", import_root="src/example", args=[1])
        self.assertEqual(result, {"kind": "return", "value": [1, 2]})
        self.assertEqual(self.probe("pair", args=[1])["kind"], "unknown")

    def test_import_paths_cannot_use_symlinks(self):
        (self.root / "link").symlink_to(self.root / "src", target_is_directory=True)
        (self.root / "alias.py").symlink_to(self.root / "src/example/data.py")
        for module, root in [("data", "link/example"), ("link.example.data", "."), ("alias", ".")]:
            self.assertEqual(self.probe("pair", module=module, import_root=root, args=[1])["kind"], "unknown")

    def test_iterators_and_exceptions(self):
        self.assertEqual(self.probe("nested"), {"kind": "return", "value": [[1, 2], [2, 3]]})
        self.assertEqual(self.probe("count", args=[3]), {"kind": "return", "value": [0, 1, 2]})
        self.assertEqual(self.probe("explode"), {"kind": "raise", "type": "ValueError"})
        self.assertEqual(self.probe("later"), {"kind": "raise", "type": "KeyError"})

    def test_import_failure_or_foreign_function(self):
        self.assertEqual(self.probe("pair", import_root=".", module="noimport")["kind"], "unknown")
        self.assertEqual(self.probe("loads", module="json", args=["1"])["kind"], "unknown")
        self.assertEqual(self.probe("loads", args=["1"])["kind"], "unknown")
        self.assertEqual(self.probe("missing")["kind"], "unknown")

    def test_keyword_removed_between_revisions(self):
        call = dict(args=[1], kwargs={"y": 3})
        self.assertEqual(self.probe("pair", **call), {"kind": "return", "value": [1, 3]})
        (self.root / "src/example/data.py").write_text("def pair(x): return x, 2")
        error = {"kind": "raise", "type": "TypeError"}
        self.assertEqual(self.probe("pair", **call), error)
        self.assertEqual(self.probe("pair"), error)

    def test_overflow_non_json_and_timeout(self):
        for name in ("huge", "infinite", "nonfinite", "unsupported"):
            self.assertEqual(self.probe(name)["kind"], "unknown")
        with patch.object(runner, "TIMEOUT", 0.2):
            self.assertEqual(self.probe("wait"), {"kind": "unknown", "reason": "Worker timed out"})

    def test_environment_and_cwd(self):
        with patch.dict("os.environ", {"PARENT_ONLY": "value"}):
            env, directory = self.probe("isolated")["value"]
        self.assertIsNone(env)
        self.assertNotEqual(directory, str(self.root))
        self.assertFalse(Path(directory).exists())

    def test_invalid_request_does_not_start_worker(self):
        cyclic = []
        cyclic.append(cyclic)
        with patch.object(runner.subprocess, "run") as spawn:
            for request in (None, "script", [], {}, {"module": "data"}):
                self.assertEqual(runner.run_probe(self.root, request)["kind"], "unknown")
            for updates in ({"import_root": "../src"}, {"import_root": "/tmp"},
                            {"import_root": "src//example"}, {"module": "example..data"},
                            {"module": "foo; bar"}, {"args": [float("nan")]},
                            {"args": ["A"*33000]}, {"args": [1 << 270]}, {"args": [None]*1030},
                            {"args": cyclic}, {"kwargs": {1: 2}}, {"extra": True}):
                self.assertEqual(self.probe("pair", **updates)["kind"], "unknown")
            for name in ("_private", "a()", "foo.bar", None):
                self.assertEqual(self.probe(name)["kind"], "unknown")
            spawn.assert_not_called()


if __name__ == "__main__":
    unittest.main()
