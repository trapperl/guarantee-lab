"""Exercise discovery, citations and controlled replays on tiny local trees."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import investigate as gl


class InvestigationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.before, self.after = (self.home / name for name in ("before", "after"))
        for tree, op in ((self.before, ">="), (self.after, ">")):
            (tree / "tests").mkdir(parents=True)
            (tree / "lib.py").write_text(f"def accepts(n):\n    return n {op} 1\n")
            (tree / "guide.md").write_text("Accepts(1) is true.\n")
            (tree / "tests/test_lib.py").write_text("assert accepts(2)\n")
            (tree / "caller.py").write_text("result = accepts(5)\n")
        (self.before / "gone.py").write_text("def previous(): pass\n")
        (self.after / "new.py").write_text("def added(): pass\n")
        self.review = gl.Review(self.before, self.after, "Refactor")
        self.ref = dict(side="after", path="lib.py", start=1, end=2)
        self.probe = dict(import_root=".", module="lib", function="accepts", args=[1], kwargs={})
        self.plan = dict(pin=self.review.pin, assessment="concern", claim="One no longer passes",
                         evidence=[self.ref], probes=[self.probe])

    def test_brief_finds_changed_definitions_and_relevant_unchanged_files(self):
        brief = self.review.brief()
        symbols = {p["path"]: p["symbols"] for p in brief["patches"]}
        self.assertEqual(symbols, {"gone.py": ["previous"], "new.py": ["added"], "lib.py": ["accepts"]})
        # Lead detection matches identifiers case-sensitively.
        self.assertEqual({r["path"] for r in brief["leads"] if r["symbol"] == "accepts"},
                         {"caller.py", "tests/test_lib.py"})
        (self.before / "guide.md").write_text("Use accepts(1).\n")
        (self.after / "guide.md").write_text("Use accepts(1).\n")
        leads = gl.Review(self.before, self.after, "Refactor").brief()["leads"]
        self.assertIn(("docs", "guide.md"), {(r["kind"], r["path"]) for r in leads})

    def test_search_deduplicates_unchanged_files_and_caps_output(self):
        result = self.review.search("ACCEPTS(", limit=2)
        self.assertEqual(result["total"], 5)
        self.assertEqual(len(result["matches"]), 2)
        self.assertTrue(result["truncated"])
        self.assertEqual(self.review.search(".*")["total"], 0)

    def test_excerpt_checks_snapshot_membership_and_ranges(self):
        self.assertEqual(self.review.excerpt(**self.ref)["lines"][1], "    return n > 1")
        for edit in (dict(path="../before/lib.py"), dict(path="gone.py"), dict(side="fix"),
                     dict(start=0), dict(start=True), dict(end=3), dict(start=2, end=1)):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                self.review.excerpt(**{**self.ref, **edit})
        (self.after / "alias.py").symlink_to(self.before / "lib.py")
        with self.assertRaises(ValueError):
            gl.Tree(self.after)

    def test_stale_plan_on_intent_or_context_change(self):
        with self.assertRaises(ValueError):
            gl.validate(gl.Review(self.before, self.after, "New contract"), self.plan)
        (self.before / "guide.md").write_text("Behavior unspecified")
        with self.assertRaises(ValueError):
            gl.validate(gl.Review(self.before, self.after, "Refactor"), self.plan)

    def test_invalid_evidence_and_probes_cannot_run(self):
        cases = (dict(evidence=[]), dict(evidence=[dict(self.ref, path="guide.md", end=1)]),
                 dict(probes=[self.probe, dict(self.probe)]), dict(probes=[]),
                 dict(probes=[self.probe, dict(self.probe, function="_private")]))
        with patch.object(gl, "run_probe") as run:
            for change in cases:
                with self.subTest(change=change), self.assertRaises(ValueError):
                    gl.investigate(self.review, dict(self.plan, **change), trusted=True)
            run.assert_not_called()

    def test_source_drift_stops_before_execution(self):
        (self.before / "guide.md").write_text("New information")
        with patch.object(gl, "run_probe") as run:
            with self.assertRaisesRegex(ValueError, "changed before execution"):
                gl.investigate(self.review, self.plan, trusted=True)
            run.assert_not_called()

    def test_validation_only_and_abstention(self):
        with patch.object(gl, "run_probe") as run:
            report = gl.investigate(self.review, self.plan)
            self.assertEqual(report["status"], "not_executed")
            self.assertEqual(report["citations"][0]["excerpt_hash"],
                             gl.digest(["def accepts(n):", "    return n > 1"]))
            uncertain = dict(self.plan, assessment="uncertain", probes=[])
            self.assertEqual(gl.investigate(self.review, uncertain, trusted=True)["status"], "inconclusive")
            run.assert_not_called()

    def test_uncertain_observations_and_typed_values(self):
        one, yes = (dict(kind="return", value=v) for v in (1, True))
        error = dict(kind="raise", type="TypeError")
        with patch.object(gl, "run_probe", side_effect=[one, yes]):
            unstable = gl.observe(self.before, self.probe)
        self.assertEqual(gl.classify(unstable, one), "unknown")
        self.assertEqual(gl.classify(one, yes), "changed")
        self.assertEqual(gl.classify(error, one), "changed_from_exception")
        self.assertEqual(gl.classify(error, error), "same")

    def test_two_versions_and_independent_repair(self):
        fix = self.home / "fix"
        fix.mkdir()
        (fix / "lib.py").write_text("def accepts(n): return 1 <= n\n")
        self.plan["probes"].append(dict(self.probe, args=[2]))
        report = gl.investigate(self.review, self.plan, trusted=True, fix=fix)
        self.assertFalse(report["releaseAuthorized"])
        self.assertEqual(report["status"], "difference_observed")
        self.assertEqual([(r["comparison"], r["restored"]) for r in report["observations"]],
                         [("changed", True), ("same", False)])

    def test_cli_rejects_duplicate_keys(self):
        path = self.home / "plan.json"
        cmd = [sys.executable, "-B", gl.__file__, self.before, self.after,
               "--intent", self.review.intent, "check", path]
        path.write_text(json.dumps(self.plan))
        self.assertEqual(json.loads(subprocess.check_output(cmd))["status"], "not_executed")
        path.write_text('{"pin":"a","pin":"b"}')
        result = subprocess.run(cmd, capture_output=True, text=True)
        self.assertEqual(result.returncode, 2)
        self.assertIn("Duplicate JSON key", result.stderr)


if __name__ == "__main__":
    unittest.main()
