"""Exercise the adapter against a simulated Bazel process."""
import contextlib
import hashlib
from io import StringIO
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import run
else:
    import run


class RunnerTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.src = self.root / "user file.rt"
        self.src.write_bytes(b"// unchanged\r\n")
        for path in ("build/rattle", "MODULE.bazel", ".bazelversion", "bazel/rules.bzl"):
            target = self.root / path
            target.parent.mkdir(exist_ok=True)
            target.touch()
        (self.root / "build/rattle").chmod(0o700)

    def call(self, fake):
        self.output = StringIO()
        with patch.object(run.platform, "system", return_value="Linux"), \
             patch.object(run.platform, "machine", return_value="x86_64"), \
             patch.object(run.shutil, "which", return_value="/fake/bazel"), \
             patch.object(run.subprocess, "run", side_effect=fake), \
             contextlib.redirect_stderr(StringIO()), contextlib.redirect_stdout(self.output):
            return run.main([str(self.src), "--rattle-dir", str(self.root)])

    def success(self, cmd, cwd):
        self.assertEqual((cwd / "src/lib.rt").read_bytes(), self.src.read_bytes())
        self.assertIn("proved = True", (cwd / "BUILD.bazel").read_text())
        self.assertIn("proves_on_build = True", (cwd / "BUILD.bazel").read_text())
        self.assertIn("--ignore_all_rc_files", cmd)
        self.assertIn("--define=checked=off", cmd)
        self.assertEqual(cmd[-1], "//:guarantee")
        self.assertNotIn("--output_groups=code", cmd)
        (cwd / "bazel-bin").mkdir()
        for name in ("guarantee.theorem", "guarantee.typing"):
            (cwd / "bazel-bin" / name).write_bytes(b"simulated")
        self.workspace = cwd
        return subprocess.CompletedProcess(cmd, 0)

    def test_staging_and_cleanup(self):
        self.assertEqual(self.call(self.success), 0)
        self.assertFalse(self.workspace.exists())
        result = json.loads(self.output.getvalue())
        self.assertEqual(result["source_sha256"], hashlib.sha256(self.src.read_bytes()).hexdigest())

    def test_build_failure(self):
        self.assertEqual(self.call(lambda cmd, cwd: subprocess.CompletedProcess(cmd, 1)), 1)
        self.assertEqual(self.output.getvalue(), "")

    def test_missing_outputs(self):
        self.assertEqual(self.call(lambda cmd, cwd: subprocess.CompletedProcess(cmd, 0)), 2)
        self.assertEqual(self.output.getvalue(), "")

    def test_changed_input(self):
        def changed(cmd, cwd):
            outcome = self.success(cmd, cwd)
            self.src.write_bytes(b"replacement")
            return outcome
        self.assertEqual(self.call(changed), 2)
        self.assertEqual(self.output.getvalue(), "")

    def test_unavailable_toolchain(self):
        (self.root / "build/rattle").unlink()
        self.assertEqual(self.call(lambda *a, **kw: self.fail("Launched without compiler")), 2)
        self.assertEqual(self.output.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
