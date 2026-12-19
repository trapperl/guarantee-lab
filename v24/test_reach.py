from copy import deepcopy
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reach import TRIAL, audit_reach, inputs, read, reviews


class ReachTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        data = inputs()
        records = reviews(data, TRIAL / "reviews")
        cls.data = {k:{"elm":v["elm"]} for k,v in data.items()}
        cls.reviews = {"elm":records["elm"]}
        cls.index = {"elm":read(TRIAL / "candidates.json")["elm"]}
        cls.followup = {"elm":read(TRIAL / "followup.json")["elm"]}

    def test_dedupes_repeated_callers_and_compares_with_sources(self):
        with patch("subprocess.run", side_effect=AssertionError("unexpected worker")):
            results = audit_reach(self.data, self.reviews, self.index, self.followup,
                                  TRIAL.parent / "fixtures")
            self.assertEqual(results["totals"]["attempted"], 1)
            self.assertEqual(results["totals"]["untried"], 2)
            self.assertEqual(results["followup"], {"matched_same":1, "other_input":1})

    def test_missing_duplicate_and_edited_reports(self):
        changed = deepcopy(self.followup)
        changed["elm"][0]["fingerprint"] = "changed"
        for reports in ({}, {"elm":self.followup["elm"]*2}, changed):
            with self.assertRaises(ValueError):
                audit_reach(self.data, self.reviews, self.index, reports)
