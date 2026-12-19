"""Exercise the published records, score rules and both command line phases."""
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import study

HERE = Path(__file__).resolve().parent
DEMO = HERE / "fixtures" / "petal"
EXAMPLES = HERE / "examples"


class StudyTests(unittest.TestCase):
    def test_offline_report_and_no_execution(self):
        with patch("replay.urlopen", side_effect=AssertionError), patch("study.measure", side_effect=AssertionError):
            result = study.replay()
        self.assertFalse(result["releaseAuthorized"])
        self.assertEqual(len(result["cases"]), 28)
        self.assertEqual(result["metrics"]["historical_regression"],
                         dict(total=10, one=8, each=8, one_only=0, each_only=0))
        self.assertEqual(result["metrics"]["historical_intended"],
                         dict(total=10, one=4, each=10, one_only=0, each_only=6))
        self.assertEqual(result["metrics"]["no_change"]["total"], 2)
        self.assertEqual(result["fresh"], dict(unchanged=19, changed=14, correct=14, unresolved=0))

    def test_pairing_retains_opposite_outcomes(self):
        self.assertEqual(study.paired([(True, False), (False, True), (True, True), (False, False)]),
                         dict(total=4, one=2, each=2, one_only=1, each_only=1))

    def test_agreement_on_other_effect_does_not_count_as_target(self):
        r = study.replay()
        pine = r["cases"]["pine"]
        self.assertIn("regression", pine["opinions"]["each"].values())
        self.assertFalse(any(pine["historical_regression"].values()))
        self.assertNotIn("reachable_regressions", pine)
        self.assertEqual(r["cases"]["leaf"]["both_effects"], {"one":False, "each":True})

    def test_input_calls_match_the_previous_first_pass(self):
        old = HERE.parent / "v19" / "trial"
        plans, obs = (study.read(old / f) for f in ("plans.json", "observations-a.json"))
        current = study.inputs()["packets"]
        for name, pair in plans.items():
            packet = current[name]
            self.assertEqual(packet["pin"], pair["a"]["pin"])
            self.assertEqual(study.dump([r["call"] for r in packet["rows"]]), study.dump(pair["a"]["probes"]))
            for prev, row in zip(obs[name]["observations"], packet["rows"], strict=True):
                for side in ("before", "after"):
                    self.assertEqual(study.dump(prev[side]), study.dump(row[side]))

    def test_missing_arm_or_unrelated_response_fails(self):
        data = study.inputs()
        pair = study.read(study.TRIAL / "answers.json")["petal"]
        packet = data["packets"]["petal"]
        self.assertRaises(ValueError, study.opinions, packet, {"one":pair["one"]})
        wrong = deepcopy(pair)
        wrong["one"]["response"]["probes"] = [2]
        self.assertRaises(ValueError, study.opinions, packet, wrong)
        wrong = deepcopy(pair)
        wrong["each"]["response"]["measurement"] = "stale"
        self.assertRaises(ValueError, study.opinions, packet, wrong)

    def test_reject_changed_answers_and_unpinned_live_replay(self):
        with tempfile.TemporaryDirectory() as folder:
            records = Path(folder)
            study.save(records / "answers.json", {})
            study.save(records / "record.json", study.read(study.TRIAL / "record.json"))
            with self.assertRaisesRegex(ValueError, "Responses changed"):
                study.replay(records=records)
        with self.assertRaisesRegex(ValueError, "pinned sources"):
            study.replay(trusted=True)

    def test_case_view_and_bad_case(self):
        args = [sys.executable, "-B", str(HERE / "study.py"), "--case"]
        r = subprocess.run(args+["petal"], text=True, capture_output=True, check=True)
        for term in ("watering.seconds", "intended", "regression", "after/README.md", "same"):
            self.assertIn(term, r.stdout)
        bad = subprocess.run(args+["missing"], text=True, capture_output=True)
        self.assertEqual(bad.returncode, 2)
        self.assertNotIn("Traceback", bad.stderr)

    def test_cli_report_matches_library_fixture(self):
        args = [sys.executable, "-B", str(HERE.parent/"v18"/"investigate.py"),
                str(DEMO/"before"), str(DEMO/"after"), "--intent", "Accept minute strings for irrigation timers"]
        capture = args + ["measure", str(EXAMPLES/"request.json")]
        dry = subprocess.run(capture, capture_output=True, check=True)
        self.assertEqual(json.loads(dry.stdout)["status"], "not_executed")
        with tempfile.TemporaryDirectory() as folder:
            packet_path = Path(folder) / "packet.json"
            packet = subprocess.run(capture+["--trust-code"], capture_output=True, check=True)
            packet_path.write_bytes(packet.stdout)
            review = args + ["assess", str(packet_path), str(EXAMPLES/"decisions.json")]
            report = json.loads(subprocess.run(review, capture_output=True, check=True).stdout)
            self.assertEqual(report["counts"], dict(intended=2, regression=1, same=2, unknown=0, unresolved=0))
            self.assertTrue(report["mixed"])
            self.assertTrue(report["needs_review"])
            self.assertFalse(report["releaseAuthorized"])
            packet_path.write_bytes(dry.stdout)
            invalid = subprocess.run(review, capture_output=True)
            self.assertEqual(invalid.returncode, 2)
            self.assertNotIn(b"Traceback", invalid.stderr)
