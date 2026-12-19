"""Offline tests for the Java replay adapter. No Git or Defects4J process runs."""
import contextlib
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

if __package__:
    from . import replay
else:
    import replay


class ReplayTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.case = replay.public_case("Cli-5")
        self.test_name = self.case["test"]
        cls, method = self.test_name.split("::")
        self.start = f"{method}({cls})\n"
        self.tool = self.root / "framework/bin/defects4j"
        self.tool.parent.mkdir(parents=True)
        self.tool.touch(mode=0o700)
        project = self.root / "framework/projects/Cli"
        (project / "trigger_tests").mkdir(parents=True)
        self.trigger = project / "trigger_tests/5"
        self.failure_log = "--- " + self.test_name + "\njava.lang.NullPointerException\n"
        self.trigger.write_text(self.failure_log, encoding="utf-8")
        rev = self.case["revisions"]
        self.csv = project / "active-bugs.csv"
        self.csv.write_text("bug.id,revision.id.buggy,revision.id.fixed\n"
                            f"5,{rev['buggy']},{rev['fixed']}\n", encoding="utf-8")
        self.git = {"--show-toplevel": str(self.root), "HEAD": replay.PIN,
                    "status": "", "hash-object": self.case["triggerBlob"]}
        self.checkouts = []
        self.outcomes = {"buggy": True, "fixed": False}

    def simulate(self, args, cwd, timeout):
        self.assertEqual(timeout, 11)
        if args[0] == "git":
            self.assertEqual(cwd, self.root)
            return self.git[args[2] if args[1] == "rev-parse" else args[1]]
        self.assertEqual(args[0], str(self.tool))
        work = Path(args[-1])
        if args[1] == "checkout":
            self.assertEqual(args[2:5], ["-p", "Cli", "-v"])
            self.assertEqual(args[5], "5b" if work.name == "buggy" else "5f")
            self.assertFalse(list(work.iterdir()))
            self.checkouts.append(work)
            (work / ".defects4j.config").write_text(f"pid=Cli\nvid={args[5]}\n")
            return ""
        self.assertEqual(args[1:-1], ["test", "-t", self.test_name, "-w"])
        self.assertEqual(cwd, work)
        fails = self.outcomes[work.name]
        (work / "all_tests").write_text(self.start)
        (work / "failing_tests").write_text(self.failure_log if fails else "")
        return f"Failing tests: 1\n  - {self.test_name}\n" if fails else "Failing tests: 0\n"

    def call(self, case="Cli-5", fake=None):
        output = io.StringIO()
        with patch.object(replay, "invoke", side_effect=fake or self.simulate), \
                contextlib.redirect_stdout(output):
            result = replay.main([case, "--defects4j", str(self.root), "--timeout", "11"])
        return result, json.loads(output.getvalue())

    def test_reproduced(self):
        code, report = self.call()
        self.assertEqual((code, report["status"]), (0, "reproduced"))
        self.assertEqual(report["evidence"]["buggy"]["failed"], [self.test_name])
        self.assertEqual(report["evidence"]["fixed"]["failed"], [])
        self.assertEqual(len(set(self.checkouts)), 2)
        self.assertTrue(all(not p.exists() for p in self.checkouts))

    def test_not_reproduced(self):
        for buggy, fixed in [(True, True), (False, False), (False, True)]:
            self.outcomes.update(buggy=buggy, fixed=fixed)
            code, report = self.call()
            self.assertEqual((code, report["status"]), (1, "not-reproduced"))

    def test_not_public(self):
        for case in ["*", "../Cli-5", "Cli-999999"]:
            self.assertEqual(self.call(case, lambda *_: self.fail("unexpected command"))[0], 2)

    def test_pin_and_source_checks(self):
        for key in ["HEAD", "status", "hash-object"]:
            with patch.dict(self.git, {key: "mismatch"}):
                self.assertEqual(self.call()[0], 2)
        self.trigger.write_text("--- other.Class::method\n")
        self.assertEqual(self.call()[0], 2)
        self.trigger.write_text(self.failure_log)
        self.csv.write_text("bug.id,revision.id.buggy,revision.id.fixed\n5,x,y\n")
        self.assertEqual(self.call()[0], 2)
        self.assertFalse(self.checkouts)

    def test_missing_malformed_or_conflicting_evidence(self):
        for name, contents in [
            ("all_tests", None), ("all_tests", ""), ("all_tests", self.start * 2),
            ("all_tests", "other(Test)\n"), ("failing_tests", None),
            ("failing_tests", "unexpected output\n"), ("failing_tests", self.failure_log),
        ]:
            def simulate(args, cwd, timeout):
                result = self.simulate(args, cwd, timeout)
                if args[1] == "test" and cwd.name == "fixed":
                    if contents is None:
                        (cwd / name).unlink()
                    else:
                        (cwd / name).write_text(contents)
                return result
            self.assertEqual(self.call(fake=simulate)[0], 2)

    def test_wrong_failure_or_console_count(self):
        for log, stdout in [
            ("--- other.Class::wrong\nError\n", "Failing tests: 1\n  - other.Class::wrong\n"),
            (self.failure_log, "Failing tests: 0\n"),
            (self.failure_log, "Failing tests: 1\n  - other.Class::wrong\n"),
            ("", "Failing tests: 0\nFailing tests: 0\n"),
        ]:
            (self.root / "all_tests").write_text(self.start)
            (self.root / "failing_tests").write_text(log)
            with self.assertRaises(ValueError):
                replay.result(self.root, self.test_name, stdout)

    def test_timeout_and_invalid_version(self):
        def timeout(*args):
            raise subprocess.TimeoutExpired("checkout", 11)

        def wrong(args, cwd, timeout):
            out = self.simulate(args, cwd, timeout)
            if args[1] == "checkout":
                (Path(args[-1]) / ".defects4j.config").write_text("pid=Cli\nvid=1f\n")
            return out
        for fake in (timeout, wrong):
            self.assertEqual(self.call(fake=fake)[0], 2)

    def test_subprocess_error(self):
        with patch.object(subprocess, "Popen") as popen, contextlib.redirect_stderr(io.StringIO()):
            process = popen.return_value.__enter__.return_value
            process.communicate.return_value = (b"Failing tests: 0\n", b"build failed")
            process.returncode = 1
            with self.assertRaises(ValueError):
                replay.invoke(["defects4j", "test"], self.root, 10)
            self.assertFalse(popen.call_args.kwargs["shell"])
            self.assertEqual(popen.call_args.kwargs["env"]["TZ"], "America/Los_Angeles")


if __name__ == "__main__":
    unittest.main()
