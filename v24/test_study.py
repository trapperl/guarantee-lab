from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from study import TRIAL, audit, check_entry, digest, inputs, reviews, score, source, summarize
from records import collect, prepare


class StudyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = inputs()
        cls.records = reviews(cls.data, TRIAL / "reviews")
        cls.meta = cls.data["cases"]["elm"]
        cls.entry = cls.records["elm"]["a"]

    def test_offline_audit_and_source_verification_do_not_execute_calls(self):
        with patch("subprocess.run", side_effect=AssertionError("unexpected execution")):
            results = audit(self.data, self.records)
            self.assertEqual(summarize(results)["all"]["cases"], 24)
            checkout = source(TRIAL.parent / "fixtures" / "elm", self.meta)
            check_entry(self.meta, self.entry, checkout)
            with self.assertRaises(ValueError):
                audit(self.data, self.records, trusted=True)

    def test_resealed_history_still_checks_requests_and_budget(self):
        for edit in ("run", "row", "arguments", "budget", "trusted", "result"):
            with self.subTest(edit=edit):
                entry = deepcopy(self.entry)
                event = next(e for e in entry["events"] if e["tool"] == "impact" and "result" in e)
                if edit == "run":
                    event["arguments"]["run"] = True
                elif edit == "row":
                    entry["answer"]["row"] = 100
                elif edit == "arguments":
                    event["arguments"]["probes"][0]["args"] = []
                elif edit == "budget":
                    entry["events"].extend([event] * 9)
                elif edit == "trusted":
                    event["trusted"] = False
                else:
                    event["result"]["rows"][0]["before"]["matched"] = -1
                entry["history"] = digest(entry["events"])
                with self.assertRaises(ValueError):
                    check_entry(self.meta, entry)

    def test_changed_sources_and_bad_citations(self):
        review = source(TRIAL.parent / "fixtures" / "elm", self.meta)
        for key in ("job", "history", "evidence_hash"):
            entry = dict(self.entry, **{key:"changed"})
            with self.assertRaises(ValueError):
                check_entry(self.meta, entry, review)
        with self.assertRaises(ValueError):
            source(TRIAL.parent / "fixtures" / "ash", self.meta)

    def test_reference_identity_is_secondary_and_label_alone_is_insufficient(self):
        target = self.data["targets"]["elm"]
        runs = [self.data[k]["elm"] for k in ("packets", "reports")]
        entry = dict(events=[], answer=dict(label="propagated", run=2, row=1))
        self.assertTrue(score(target, entry, runs)["exact"])
        alternate = dict(target, entry=dict(target["entry"], function="different"))
        scored = score(alternate, entry, runs)
        self.assertTrue(scored["success"])
        self.assertFalse(scored["reference"])
        control = [self.data[k]["ash"] for k in ("packets", "reports")]
        self.assertFalse(score(target, entry, control)["success"])
        self.assertFalse(score(target, dict(events=[], answer=None), [])["success"])

    def test_missing_reviews_are_retained_and_assignment_excludes_answers(self):
        data = {k:{"elm":v["elm"]} for k,v in self.data.items()}
        with TemporaryDirectory() as folder:
            slots, dest = Path(folder) / "slots", Path(folder) / "reviews"
            prepare(data, TRIAL.parent / "fixtures", slots)
            self.assertEqual({p.name for p in (slots / "elm-a").iterdir()},
                             {"before", "after", "assignment.json"})
            collect(data, slots, dest)
            result = summarize(audit(data, reviews(data, dest)))
            self.assertEqual(result["agreement"], 0)
            self.assertEqual(result["missing"], ["elm-a", "elm-b"])
            (dest / "elm.json").write_text("{}")
            with self.assertRaises(ValueError):
                reviews(data, dest)
