"""Self-contained smoke tests. Only the generated fixture code runs."""
import errno
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import isolate
else:
    import isolate


_SOURCE = """
import os
from pathlib import Path
import socket

def attempt(operation):
    try:
        operation()
    except OSError as error:
        return error.errno
    return 0

def restrictions():
    local = Path(__file__).with_name('sample.txt')
    return [
        sorted(os.listdir('/')), dict(os.environ), local.read_text(),
        attempt(lambda: Path(OUTSIDE).read_text()),
        attempt(lambda: local.write_text('changed')),
        attempt(lambda: Path('/new-file').touch()),
        attempt(lambda: socket.socket(socket.AF_INET).close()),
        attempt(lambda: socket.socket(socket.AF_UNIX).close()),
        attempt(lambda: os.execv('/nonexistent', ['no'])),
    ]

on_import = restrictions()

def inspect_limits():
    return [on_import, restrictions()]

def double(n):
    return 2 * n

def lazy_codec():
    return bytes([0x8a]).decode("windows-1250")

def caller(n):
    return double(n)
"""


def _call(function, *args):
    return dict(import_root=".", module="sample", function=function, args=list(args), kwargs={})


class Isolation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / "assigned"
        self.folder.mkdir()
        outside = self.folder.parent / "other-snapshot.txt"
        outside.write_text("outside")
        (self.folder / "sample.txt").write_text("inside")
        (self.folder / "sample.py").write_text(f"OUTSIDE = {str(outside)!r}\n" + _SOURCE)

    @unittest.skipUnless(sys.platform == "linux", "Requires Linux isolation")
    def test_restrictions_before_import_and_during_call(self):
        checks = [["runtime", "snapshot"], {}, "inside", errno.ENOENT, errno.EROFS,
                  errno.EROFS, errno.EPERM, errno.EPERM, errno.EPERM]
        with patch.dict(os.environ, {"TEST_CREDENTIAL": "private"}):
            for run in (isolate.run, isolate.run_probe):
                with self.subTest(run=run):
                    result = run(self.folder, _call("inspect_limits"))
                    self.assertEqual(result, dict(kind="return", value=[checks, checks]))
        self.assertEqual((self.folder / "sample.txt").read_text(), "inside")

    @unittest.skipUnless(sys.platform == "linux", "Requires Linux isolation")
    def test_package_in_source_folder(self):
        package = self.folder / "src" / "helpers"
        package.mkdir(parents=True)
        (package / "__init__.py").touch()
        (package / "counts.py").write_text("def plus_one(n): return n + 1\n")
        call = dict(_call("plus_one", 5), import_root="src", module="helpers.counts")
        for run in (isolate.run, isolate.run_probe):
            with self.subTest(run=run):
                self.assertEqual(run(self.folder, call), dict(kind="return", value=6))

    @unittest.skipUnless(sys.platform == "linux", "Requires Linux isolation")
    def test_trace(self):
        response = isolate.run_traced(self.folder, _call("caller", 5), _call("double", 5))
        self.assertEqual(response["observation"], dict(kind="return", value=10))
        self.assertEqual(response["trace"]["status"], "matched")
        self.assertEqual([frame["function"] for frame in response["trace"]["frames"]],
                         ["caller", "double"])

    def test_lazy_codec_after_chroot(self):
        for run in (isolate.run, isolate.run_probe):
            self.assertEqual(run(self.folder, _call("lazy_codec")), dict(kind="return", value="Š"))

    @unittest.skipUnless(sys.platform == "linux", "Requires Linux isolation")
    def test_linked_tree_rejected(self):
        (self.folder / "extra").symlink_to(self.folder.parent / "other-snapshot.txt")
        self.assertEqual(isolate.run(self.folder, _call("double", 5))["kind"], "unknown")

    def test_fail_closed(self):
        with patch.object(isolate.sys, "platform", "unsupported"), \
                patch.object(isolate.subprocess, "run") as launch:
            result = isolate.run(self.folder, _call("double", 5))
            self.assertEqual(result["kind"], "unknown")
            launch.assert_not_called()
        with patch.object(isolate.subprocess, "run", side_effect=OSError):
            call = _call("double", 5)
            self.assertEqual(isolate.run_probe(self.folder, call)["kind"], "unknown")
            response = isolate.run_traced(self.folder, call, call)
            self.assertEqual(response["trace"]["status"], "unknown")
            self.assertEqual(response["observation"]["kind"], "unknown")


if __name__ == "__main__":
    unittest.main()
