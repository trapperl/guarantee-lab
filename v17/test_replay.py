import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from check import check
from replay import IDS, ROOT, examples, index, pool, read, replay, score, validate_review, verify


class StudyTests(unittest.TestCase):
    def test_material_is_pinned(self):
        for name in ("freeze", "responses", "exploration", "additional"):
            verify(read(f"trial/{name}.json"))
        with tempfile.TemporaryDirectory() as tmp:
            Path(tmp, "record").write_text("replacement")
            with self.assertRaises(ValueError):
                verify({"record": "0" * 64}, Path(tmp))

    def test_briefs_exclude_outcomes(self):
        for role in "ABCD":
            data = json.loads(subprocess.check_output(
                [sys.executable, "-B", str(ROOT / "replay.py"), "--brief", role]))
            self.assertEqual(set(data), {"prompt", "cases"} | ({"first_review"} if role == "D" else set()))
            self.assertEqual([p["id"] for p in data["cases"]], IDS)
            for p in data["cases"]:
                self.assertEqual(set(p), {"id", "intent", "context", "before", "after"})

    def test_incomplete_rows_and_rulings(self):
        responses = read("trial/A.json")
        with self.assertRaises(ValueError):
            index(responses[:-1] + [responses[0]])
        with self.assertRaises(ValueError):
            validate_review(responses, {}, index(read("trial/key.json")))

    def test_checker_requires_a_change(self):
        p = dict(before="x = 1\nreturn x", after="x = 2\nreturn x")
        flag = dict(verdict="flag", input="run()", old="1", new="2", reason="value", quote="x = 2")
        self.assertEqual(check(p, flag), "flag")
        for invalid in [dict(quote="return x"), dict(quote="x = 3"), dict(input=""), dict(new="1")]:
            self.assertEqual(check(p, {**flag, **invalid}), "unsure")

    def test_disagreement_and_abstention(self):
        self.assertEqual(pool(["clear", "unsure"]), "unsure")
        self.assertEqual(pool(["flag", "clear"]), "flag")
        self.assertEqual(pool(["flag", "clear"], both=True), "unsure")
        self.assertEqual(pool(["clear", "clear"]), "clear")

    def test_cause_agreement_is_stricter_than_verdict_agreement(self):
        args = (["k"], {"k"}, {r: {"k": "flag"} for r in "AB"},
                {r: {"k": {"match": r == "B"}} for r in "AB"}, "AB")
        self.assertEqual(score(*args)["hits"], ["k"])
        self.assertEqual(score(*args, both=True)["hits"], [])
        self.assertEqual(score(*args, both=True)["other"], ["k"])

    def test_primary(self):
        report = replay()
        self.assertFalse(report["releaseAuthorized"])
        self.assertEqual(report["same_raw_verdicts"], 20)
        self.assertEqual(len(report["screen"]["targets"]), 8)
        self.assertEqual(len(report["screen"]["controls"]), 10)
        for group, n in {"A": 7, "B": 8, "C": 9, "A+check": 7, "AB union": 8,
                         "AC union": 9, "AB both": 7, "AC both": 7}.items():
            result = report["primary"][group]
            self.assertEqual(len(result["hits"]), n, group)
            self.assertEqual(result["controls"], ["P03"])
            self.assertEqual(len(result["missed"]), 10-n)
        self.assertEqual(report["primary"]["AC union"]["added"], ["P04", "P12"])
        self.assertEqual(report["primary"]["AC union"]["unsure"], ["P16"])
        self.assertEqual(report["sensitivity"]["AB union"], 9)
        self.assertEqual(report["sensitivity"]["AC union"], 9)

    def test_followup_is_not_pooled_with_primary(self):
        report = replay()
        self.assertNotIn("AD union", report["primary"])
        d = report["exploratory"]["AD union"]
        self.assertEqual(d["added"], ["P04"])
        self.assertEqual(d["controls"], ["P03", "P08", "P18"])
        self.assertEqual(d["surfaced"], 12)

    def test_stored_outputs_are_reproducible(self):
        self.assertEqual(replay(), read("trial/results.json"))
        self.assertEqual(json.loads(json.dumps(examples())), read("trial/examples.json"))

    def test_reductions_are_separate(self):
        demo = examples()
        self.assertEqual(sorted(demo["reductions"]), IDS)
        for case in demo["reductions"].values():
            self.assertTrue(case["scope"])
            self.assertNotEqual(case["before"], case["after"])
        self.assertEqual(demo["other_inputs"]["P04_root"], ["/", "/srv/app/"])


if __name__ == "__main__":
    unittest.main()
