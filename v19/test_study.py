import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import study
from review import convert
from discover import Review

HERE = Path(__file__).resolve().parent


class ReliabilityTests(unittest.TestCase):
    def test_complete_offline_study(self):
        with patch("study.observe", side_effect=AssertionError), patch("replay.urlopen", side_effect=AssertionError):
            r = study.replay()
        self.assertEqual(r["mode"], "recorded")
        self.assertFalse(r["releaseAuthorized"])
        self.assertEqual(len(r["cases"]), 20)
        for arm in study.PASSES:
            self.assertEqual(r["summary"][arm]["recovered"]["count"], 8)
            self.assertEqual(r["summary"][arm]["target_witness"]["count"], 9)
            self.assertEqual(r["summary"][arm]["control_alerts"]["count"], 6)
        self.assertEqual(r["summary"]["paired"]["assessment_agreement"]["total"], 20)
        self.assertEqual(r["totals"]["probes"], 229)
        self.assertEqual(r["totals"]["unknown"], 0)
        self.assertEqual(r["tools"]["submit"], 40)

    def test_wilson_bounds(self):
        self.assertEqual(study.interval(8, 10)["wilson95"], [49.0, 94.3])
        self.assertEqual(study.interval(0, 10)["wilson95"][0], 0)
        self.assertEqual(study.interval(20, 20)["wilson95"], [83.9, 100])
        with self.assertRaises(ValueError):
            study.interval(5, 0)

    def test_paired_summary_can_disagree(self):
        yes = dict(verified=True, assessment="concern", witness=True)
        no = dict(verified=False, assessment="uncertain", witness=False)
        panel = {"x": dict(regression=True, a=yes, b=no),
                 "y": dict(regression=False, a=dict(yes, verified=False), b=no)}
        result = study.summarize(panel)
        self.assertEqual(result["paired"]["both_recovered"]["count"], 0)
        self.assertEqual(result["paired"]["either_recovered"]["count"], 1)
        self.assertEqual(result["paired"]["either_alerted"]["count"], 1)
        self.assertEqual(result["paired"]["both_alerted"]["count"], 0)
        self.assertEqual(result["paired"]["assessment_agreement"]["count"], 0)
        self.assertEqual(result["paired"]["verified_agreement"]["count"], 1)

    def test_concern_and_witness_do_not_imply_recovery(self):
        case = study.replay()["cases"]["elm"]
        self.assertTrue(case["a"]["witness"])
        self.assertFalse(case["a"]["verified"])
        self.assertFalse(case["b"]["claim_matches"])

    def test_unknown_stale_and_wrong_match_rejected(self):
        old = {"kind": "return", "value": 1}
        new = {"kind": "return", "value": 2}
        row = dict(before=old, after=new, fix=old, restored=True)
        plan = {"assessment": "concern"}
        judgment = dict(claim_matches=True, matching_probes=[1], reason="Relevant")
        self.assertTrue(study.score_one(True, plan, [row], judgment)["verified"])
        for invalid in (dict(row, after=old), dict(row, after={"kind": "unknown"}),
                        dict(row, fix=new), dict(row, before={"kind":"raise","type":"KeyError"})):
            with self.assertRaises(ValueError):
                study.score_one(True, plan, [invalid], judgment)
        for bad in ([0], [2], [True], [1,1]):
            with self.assertRaises(ValueError):
                study.score_one(True, plan, [row], dict(judgment, matching_probes=bad))

    def test_traces_bind_final_plan(self):
        d = study.load_inputs()
        study.submissions(d)
        trace, plan = d["traces"]["mint"]["a"], d["plans"]["mint"]["a"]
        with self.assertRaises(ValueError):
            study.verify_trace(trace[:-1], plan)
        with self.assertRaises(ValueError):
            study.verify_trace(trace, dict(plan, assessment="intended"))

    def test_input_pin(self):
        read_original = study.read
        def drift(path):
            data = read_original(path)
            if path.stem == "targets":
                data["pine"]["target"] = "anything"
            return data
        with patch("study.read", drift):
            with self.assertRaisesRegex(ValueError, "Input drift"):
                study.load_inputs()

    def test_exploratory_revisions_excluded_from_scores(self):
        d = study.load_inputs()
        extra = study.augmented(d)
        for name in ("kite", "leaf"):
            self.assertIsNone(d["revisions"][name]["fix"])
            self.assertNotIn("fix", d["manifest"][name])
            self.assertIn("fix", extra["manifest"][name])
        self.assertEqual(len(extra["revisions"]), 20)

    def test_execution_requires_sources(self):
        with self.assertRaisesRegex(ValueError, "requires sources"):
            study.replay(trusted=True)

    def test_session_and_single_submission(self):
        import shutil
        demo = HERE.parent / "v18" / "demo"
        plan = study.read(demo / "plan.json")
        req = dict(assessment=plan["assessment"], claim=plan["claim"],
                   evidence=[list(x.values()) for x in plan["evidence"]],
                   probes=[list(x.values()) for x in plan["probes"]])
        with tempfile.TemporaryDirectory() as tmp:
            slot = Path(tmp) / "demo"
            shutil.copytree(demo, slot, ignore=shutil.ignore_patterns("plan.json"))
            info = dict(pin=plan["pin"], intent="Simplify seat allocation")
            (slot / "assignment.json").write_text(json.dumps(info))
            rev = Review(slot / "before", slot / "after", info["intent"])
            self.assertEqual(convert(rev, req), plan)
            def command(*args):
                return subprocess.run([sys.executable, "-B", str(HERE / "review.py"), str(slot), *args],
                                      input=json.dumps(req), text=True, capture_output=True)
            self.assertEqual(command("brief").returncode, 0)
            self.assertEqual(json.loads(command("check").stdout)["status"], "not_executed")
            self.assertNotEqual(command("submit").returncode, 0)
            self.assertFalse((slot / "plan.json").exists())
            self.assertEqual(command("submit", "--trust-code").returncode, 0)
            self.assertEqual(study.read(slot / "plan.json"), plan)
            self.assertNotEqual(command("submit", "--trust-code").returncode, 0)
            trace = [json.loads(s) for s in (slot / "trace.jsonl").read_text().splitlines()]
            self.assertEqual(study.verify_trace(trace, plan)["submit"], 1)
