"""Protect the pairing, denominators and boundaries of the recorded study."""
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import study


class Study(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = study.inputs()
        cls.records = study.reviews(cls.data, study.TRIAL / "reviews")

    def test_default_never_runs_projects(self):
        with patch("subprocess.run", side_effect=AssertionError("Executed a project")), \
                patch("replay.urlopen", side_effect=AssertionError("Fetched sources")):
            result = study.audit(self.data, self.records)
            summary = study.summarize(self.data, result)
        self.assertEqual(len(result), 32)
        for arm in study.ARMS:
            self.assertEqual(summary["details"][arm]["missing"], [])
        self.assertEqual(summary["scores"]["fixture_both"]["total"], 12)
        self.assertEqual(summary["scores"]["aligned_breaks"]["total"], 3)
        self.assertEqual(summary["scores"]["historical_breaks"]["total"], 10)
        self.assertEqual(summary["scores"]["historical_goals"]["total"], 10)

    def test_source_checks_on_all_bundled_cases(self):
        for name, meta in self.data["cases"].items():
            if meta["group"] != "fixture":
                continue
            r = study.replay_source(self.data, name, study.HERE / "fixtures")
            for arm in study.ARMS:
                study.check_entry(self.data["packets"][name], self.records[name][arm], arm, r)

    def test_wrong_arm_or_different_leads(self):
        packet = self.data["packets"]["alder"]
        entry = deepcopy(self.records["alder"]["tools"])
        with self.assertRaisesRegex(ValueError, "arm"):
            study.check_entry(packet, entry, "base")
        entry["events"][0]["leads"] = "edited"
        review = study.replay_source(self.data, "alder", study.HERE / "fixtures")
        with self.assertRaisesRegex(ValueError, "leads"):
            study.check_entry(packet, entry, "tools", review)

    def test_missing_slots_count_as_misses(self):
        result = study.audit(self.data, self.records)
        for pair in result.values():
            pair["base"] = None
        summary = study.summarize(self.data, result)
        self.assertEqual(len(summary["details"]["base"]["missing"]), 32)
        self.assertEqual(summary["scores"]["fixture_both"]["base"], 0)
        self.assertEqual(summary["scores"]["fixture_both"]["total"], 12)
        self.assertEqual(summary["agreement"]["goal"], 0)

    def test_reject_substituted_answers(self):
        with self.assertRaisesRegex(ValueError, "measurement"):
            study.check_entry(self.data["packets"]["ash"], self.records["elm"]["base"], "base")
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            study.save(folder / "submissions.json", {n:study.digest(v) for n,v in self.records.items()})
            for name in self.records:
                study.save(folder / (name + ".json"), {})
            with self.assertRaisesRegex(ValueError, "record"):
                study.reviews(self.data, folder)

    def test_replay_needs_trusted_sources(self):
        with self.assertRaises(ValueError):
            study.audit(self.data, self.records, trusted=True)
        with self.assertRaises(ValueError):
            study.replay_source(self.data, "alder", study.HERE / "fixtures", trusted=1)

    def test_original_paired_scores(self):
        report = study.summarize(self.data, study.audit(self.data, self.records))
        scores = report["scores"]
        self.assertEqual(scores["historical_breaks"]["tools_only"], ["quartz"])
        self.assertEqual(scores["historical_breaks"]["base_only"], [])
        self.assertEqual(report["agreement"], dict(documentation=30, goal=32, compatibility=30))
        for arm in study.ARMS:
            self.assertEqual(scores["fixture_both"][arm], 12)
            self.assertEqual(scores["aligned_breaks"][arm], 3)
            self.assertEqual(scores["historical_goals"][arm], 10)


class CallerIntegration(unittest.TestCase):
    """Follow each aligned break into the actual downstream function after scoring."""
    def check_caller(self, case, module, function, args, before, after):
        data = study.inputs()
        r = study.source(study.HERE / "fixtures" / case, data, case)
        call = dict(import_root=".", module=module, function=function, args=args, kwargs={})
        packet = study.measure(r, dict(pin=r.pin, probes=[call]), trusted=True)
        row = packet["rows"][0]
        self.assertEqual(row["comparison"], "changed")
        for side, value in (("before", before), ("after", after)):
            self.assertEqual(row[side], dict(kind="return", value=value))

    def test_duty_allocation(self):
        tickets = study.inputs()["targets"]["alder"]["probe"]["args"][0]
        self.check_caller("alder", "duty", "issue_next", [tickets, "Sam"],
                          {"assigned_to":"Sam", "work_order":"M31"},
                          {"assigned_to":"Sam", "work_order":"M32"})

    def test_headline_act(self):
        self.check_caller("frost", "stages", "headliner", ["courtyard"], "The Terns", "Harbour Trio")

    def test_crate_paperwork(self):
        first = "south / stop 3 / papers in BY8"
        self.check_caller("kelp", "slips", "print_queue", ["river"],
                          [first, "south / stop 7 / papers in PX9"],
                          [first, "south / stop 7 / papers in AX4"])
