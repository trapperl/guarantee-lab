from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

if __package__:
    from . import plain
else:
    import plain


ELM = Path(__file__).resolve().parents[1] / "v24" / "fixtures" / "elm"


def call(**changes):
    return dict(import_root=".", module="patch", function="addresses",
                args=[["S2", "W1"]], kwargs={"preset": "tour"}) | changes


class PlainTests(unittest.TestCase):
    def test_validation_is_offline_and_strict(self):
        with patch.object(plain.importlib, "import_module", side_effect=AssertionError), \
                patch.object(subprocess, "run", side_effect=AssertionError):
            example = call(module="_parseaddr", import_root="Lib/email")
            self.assertEqual(plain.check(example), example)
            for bad in [None, {}, call(extra=0), call(import_root="../"),
                        *(call(module=m) for m in ("m.n", "mod.py", "setup", "tests",
                                                  "test_patch", "patch_test", "if")),
                        call(function="_private"), call(function="a.b"), call(args=()),
                        call(kwargs={"bad name": 1}), call(args=[{0: 1}]), call(args=[(1,)]),
                        call(args=[1 << 256]), call(args=[float("inf")]), call(args=[None]*1024),
                        call(args=["é"*17000])]:
                with self.assertRaises(ValueError):
                    plain.check(bad)
            self.assertEqual(plain.run(ELM / "before", call(module="setup"))["kind"], "unknown")

    def test_two_snapshots_and_binding_or_application_errors(self):
        for side, last in (("before", 13), ("after", 15)):
            self.assertEqual(plain.run(ELM / side, call()), dict(kind="return", value=[1, last]))
        for kwargs, name in (({}, "TypeError"), ({"preset": "invalid"}, "KeyError")):
            self.assertEqual(plain.run(ELM / "after", call(kwargs=kwargs)),
                             dict(kind="raise", type=name))

    def test_isolation_local_import_output_and_iterators(self):
        with TemporaryDirectory() as folder:
            root = Path(folder) / "Lib" / "email"
            root.mkdir(parents=True)
            (root / "_sample.py").write_text("""
import os
import sys
counter = 0
print("module output")
def example():
    global counter
    counter += 1
    os.write(1, b'raw output')
    yield (counter, sys.flags.isolated, sys.flags.no_site, sys.flags.dont_write_bytecode)
""")
            probe = call(import_root="Lib/email", module="_sample", function="example",
                         args=[], kwargs={})
            for _ in range(2):
                self.assertEqual(plain.run(folder, probe), dict(kind="return", value=[[1, 1, 1, 1]]))
            self.assertFalse((root / "__pycache__").exists())

    def test_missing_foreign_or_unobservable_code_is_unknown(self):
        with TemporaryDirectory() as folder:
            root = Path(folder) / "before"
            root.mkdir()
            outside = Path(folder) / "outside.py"
            outside.write_text("def example(): return 7")
            (root / "linked.py").symlink_to(outside)
            (root / "json.py").write_text("def example(): return 8")
            (root / "broken.py").write_text("raise ValueError('import')")
            (root / "foreign.py").write_text("from json import loads as example")
            (root / "missingdep.py").write_text("def example(): import absent_package_xyz")
            (root / "bytesout.py").write_text("def example(): return b'unsupported'")
            (root / "large.py").write_text("def example(): return iter(range(1000000))")
            for module in ("linked", "json", "broken", "foreign", "missingdep",
                           "bytesout", "large", "missing"):
                with self.subTest(module=module):
                    result = plain.run(root, call(module=module, function="example", args=[], kwargs={}))
                    self.assertEqual(result.keys(), {"kind", "reason"})
                    self.assertEqual(result["kind"], "unknown")

    def test_timeout_is_inconclusive_with_no_retry(self):
        with patch.object(subprocess, "run", side_effect=subprocess.TimeoutExpired("worker", 3)) as run:
            result = plain.run(ELM / "before", call())
        self.assertEqual(result["kind"], "unknown")
        run.assert_called_once()
        self.assertEqual(run.call_args.kwargs["timeout"], 3)
