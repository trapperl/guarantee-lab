"""Offline tests of the frozen paired study and counterfactual scoring outcomes."""
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import checks
import records
import scoring
import study
from desk import digest, ledger, save


class StudyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = records.load()
        cls.reviews = records.pairs(cls.data, records.TRIAL / "reviews")
        cls.replays = records.pairs(cls.data, records.TRIAL / "replays")

    def test_offline_report_does_not_execute_reviewed_code(self):
        with patch("subprocess.run", side_effect=AssertionError):
            report, _ = study.audit(self.data, self.reviews, self.replays)
        summary = report["overall"]
        self.assertEqual([summary[k] for k in ("positives", "known", "ties")], [16, 59, 20])
        self.assertEqual([g["known"] for g in report["groups"].values()], [38, 4, 17])
        self.assertEqual(summary["same_caller_input"], 31)
        self.assertIsNone(summary["sign_test_p"])
        for arm, inputs in zip(records.ARMS, (146, 149)):
            result = summary[arm]
            self.assertEqual(result["inputs"], inputs)
            self.assertEqual(result["control_statuses"], {"none": 4})
            for key in ("primary", "linked"):
                self.assertEqual(result[key], dict(hits=59, pooled=1, mean=1, complete=16))
        self.assertEqual(summary["lab"]["relations"]["unknown"], 3)

    def test_source_only_check(self):
        entries = self.reviews["cedar"]
        with patch("subprocess.run", side_effect=AssertionError):
            result = scoring.score_case(self.data, "cedar", entries, self.replays["cedar"],
                                        records.HERE / "fixtures" / "cedar")
        self.assertEqual(result["lab"]["relations"], dict(matched_same=4, matched_changed=4))
        corrupt = deepcopy(entries)
        corrupt["plain"]["citations"][0] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Citation drift"):
            scoring.score_case(self.data, "cedar", corrupt, self.replays["cedar"],
                               records.HERE / "fixtures" / "cedar")

    def test_missing_answer_gets_no_credit(self):
        pair = dict(self.reviews["ruby"], plain=dict(answer=None, events=[]))
        saved = dict(self.replays["ruby"], plain=dict(submission=digest(pair["plain"]),
                                                     observations=[], links={}))
        case = scoring.score_case(self.data, "ruby", pair, saved)
        self.assertEqual(case["plain"]["status"], "missing")
        self.assertEqual(scoring.summarize([case])["lab_wins"], 1)

    def test_caller_survives_missing_or_unmatched_direct_input(self):
        entry = self.reviews["ruby"]["plain"]
        log = ledger(entry["events"])
        answer = deepcopy(entry["answer"])
        direct, caller, _ = answer["findings"][0]
        known = {records.address(log[caller-1]["call"])}
        for i, rel in ((0, {}), (direct, {str(caller): "other_input"})):
            answer["findings"][0][0] = i
            claim, = scoring.classify_claims(known, log, answer, ["changed"] * len(log), rel)
            self.assertTrue(claim["primary"])
            self.assertFalse(claim["linked"])
        outside, = scoring.classify_claims(set(), log, answer, ["changed"] * len(log), {})
        self.assertFalse(outside["primary"])

    def test_repeats_must_be_known_and_preserve_types(self):
        def ret(x):
            return {"kind": "return", "value": x}
        row = dict(before=ret(1), after=ret(True))
        repeats = {k: [v, v] for k, v in row.items()}
        self.assertEqual(checks.reproduce(row, repeats), "changed")
        repeats["after"][1] = ret(1)
        self.assertEqual(checks.reproduce(row, repeats), "unverified")
        unknown = dict(kind="unknown", reason="timeout")
        row["after"] = unknown
        repeats["after"] = [unknown, unknown]
        self.assertEqual(checks.reproduce(row, repeats), "unverified")
        repeats["after"].pop()
        with self.assertRaisesRegex(ValueError, "two replays"):
            checks.reproduce(row, repeats)

    def test_replay_drift_and_trace_substitution(self):
        pair, saved = self.reviews["cedar"], self.replays["cedar"]
        altered = deepcopy(saved)
        changed_id = pair["plain"]["answer"]["findings"][0][1]
        altered["plain"]["observations"][changed_id-1]["after"][1] = dict(kind="return", value=0)
        score = scoring.score_case(self.data, "cedar", pair, altered)
        self.assertEqual(score["plain"]["primary"], 3)
        self.assertEqual(score["plain"]["unverified"], 1)
        links = altered["plain"]["links"]
        first, second, *_ = links
        links[first] = links[second]
        with self.assertRaisesRegex(ValueError, "input mismatch"):
            scoring.score_case(self.data, "cedar", pair, altered)

    def test_request_history_and_pair_integrity(self):
        pair = deepcopy(self.reviews["ruby"])
        pair["plain"]["events"][0]["args"] = {"unexpected": True}
        with self.assertRaisesRegex(ValueError, "Changed submission"):
            scoring.score_case(self.data, "ruby", pair, self.replays["ruby"])
        with TemporaryDirectory() as tmp:
            dest = Path(tmp) / "records"
            records.store_pairs({"ruby": pair}, dest)
            path = dest / "ruby.json"
            path.unlink()
            save(path, self.reviews["ruby"])
            with self.assertRaisesRegex(ValueError, "Pair drift"):
                records.pairs(dict(cases={"ruby": {}}), dest)

    def test_no_implicit_trust(self):
        with self.assertRaisesRegex(ValueError, "Trust"):
            checks.rerun(None, None, {})
        with self.assertRaisesRegex(ValueError, "source"):
            study.audit(self.data, self.reviews, self.replays, trusted=True)
        with self.assertRaisesRegex(ValueError, "boolean"):
            study.audit(self.data, self.reviews, self.replays, Path("."), trusted="false")

    def test_offline_checks_start_digest_and_catalog(self):
        for index, key, value, error in ((0, "digest", "bad", "Changed start"),
                                         (1, "tool", "invented", "Unknown tool")):
            entry = deepcopy(self.reviews["ruby"]["lab"])
            entry["events"][index][key] = value
            entry["history"] = digest(entry["events"])
            with self.assertRaisesRegex(ValueError, error):
                checks.check_submission(self.data["cases"]["ruby"], self.data["manifest"]["ruby"],
                                        "lab", entry)

    def test_pooled_mean_and_sign_test(self):
        cases = [scoring.score_case(self.data, n, self.reviews[n], self.replays[n])
                 for n in ("ruby", "cedar", "ash")]
        cases[0]["plain"].update(primary=0, linked=0)
        summary = scoring.summarize(cases)
        self.assertEqual(summary["plain"]["primary"]["pooled"], 4/5)
        self.assertEqual(summary["plain"]["primary"]["mean"], 1/2)
        self.assertEqual(summary["sign_test_p"], 1)
        self.assertAlmostEqual(scoring.sign_test(6, 1), 0.125)
        self.assertAlmostEqual(scoring.sign_test(0, 6), 0.03125)


if __name__ == "__main__":
    unittest.main()
