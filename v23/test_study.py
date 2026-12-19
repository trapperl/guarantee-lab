"""Check offline scores, frozen assignments, evidence replay and missing reviews."""
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import study


class DownstreamStudy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = study.inputs()
        cls.records = study.reviews(cls.data, study.TRIAL / "reviews")

    def test_offline_results(self):
        with patch("subprocess.run", side_effect=AssertionError("Executed code")), \
                patch("replay.urlopen", side_effect=AssertionError("Used network")):
            result = study.audit(self.data, self.records)
        summary = study.summarize(result)
        for group, total in (("fresh", 12), ("prior", 6), ("upstream", 6), ("all", 24)):
            self.assertEqual(summary[group]["joint"], dict(total=total, base=total, tools=total,
                                                           base_only=[], tools_only=[]))
        self.assertEqual(summary["all"]["nonempty"]["total"], 16)
        for arm in study.ARMS:
            self.assertEqual(summary[arm]["missing"], [])
            self.assertEqual(summary[arm]["false_links"], [])

    def test_compare_mechanisms_with_measurements(self):
        meaning = {"propagated":("matched_changed", True), "absorbed":("matched_same", False),
                   "independent":("not_reached", True), "bypassed":("not_reached", False)}
        for name, target in self.data["targets"].items():
            report = self.data["reports"][name]
            trace = report["rows"][0]
            if target["expected"] == "other":
                self.assertEqual(trace["relation"], "other_input")
            else:
                self.assertEqual((trace["relation"], bool(report["downstream"]["required"])),
                                 meaning[target["expected"]])
            for side in ("before", "after"):
                self.assertNotEqual(trace[side]["status"], "unknown")

    def test_unknown_reach_never_earns_a_skip(self):
        report = deepcopy(self.data["reports"]["bronze"])
        trace = report["rows"][0]
        trace["before"]["status"] = "unknown"
        with self.assertRaisesRegex(ValueError, "target reach"):
            study._check_reference(self.data["targets"]["bronze"], report["downstream"]["rows"][0], trace)

    def test_helper_substitution_is_a_route_change(self):
        trace = self.data["reports"]["jade"]["rows"][0]
        old = trace["before"]
        new = deepcopy(old)
        new["frames"][1]["line"] += 1
        self.assertEqual(study._relation("same", old, new), "matched_same")
        new["frames"][1]["function"] = "other_helper"
        self.assertEqual(study._relation("same", old, new), "route_changed")

    def test_paired_inputs(self):
        for name in self.data["cases"]:
            base, tools = [study.job(self.data, name, arm) for arm in study.ARMS]
            for key in ("packet", "downstream"):
                self.assertEqual(study.dump(base[key]), study.dump(tools[key]))
            self.assertNotIn("trace", base)
            self.assertNotIn("relation", tools["trace"])
            with self.assertRaisesRegex(ValueError, "Assignment"):
                study.check_entry(base, self.records[name]["tools"])

    def test_nonexecution_source_audit(self):
        with patch("subprocess.run", side_effect=AssertionError("Executed a fixture")):
            for name, meta in self.data["cases"].items():
                if meta["group"] == "upstream":
                    continue
                root = study.HERE if meta["group"] == "fresh" else study.HERE.parent / "v22"
                r = study.replay(self.data, name, root / "fixtures" / meta["origin"])
                for arm in study.ARMS:
                    study.check_entry(study.job(self.data, name, arm), self.records[name][arm], r)

    def test_detect_changed_brief_or_answer(self):
        review = study.replay(self.data, "jade", study.HERE / "fixtures" / "jade")
        entry = deepcopy(self.records["jade"]["tools"])
        entry["events"][0]["digest"] = "modified"
        with self.assertRaisesRegex(ValueError, "Different brief"):
            study.check_entry(study.job(self.data, "jade", "tools"), entry, review)
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            study.save(directory / "submissions.json", {k:study.digest(v) for k,v in self.records.items()})
            for name in self.records:
                study.save(directory / (name + ".json"), {})
            with self.assertRaisesRegex(ValueError, "Changed review"):
                study.reviews(self.data, directory)

    def test_missing_is_not_a_skip(self):
        records = deepcopy(self.records)
        records["bronze"]["tools"] = None
        summary = study.summarize(study.audit(self.data, records))
        self.assertEqual(summary["tools"]["missing"], ["bronze"])
        self.assertEqual(summary["fresh"]["path"]["base_only"], ["bronze"])
        self.assertEqual(summary["fresh"]["joint"]["tools"], 11)
        self.assertEqual(summary["fresh"]["joint"]["total"], 12)

    def test_require_sources_and_explicit_trust(self):
        with self.assertRaises(ValueError):
            study.audit(self.data, self.records, trusted=True)
        with self.assertRaises(ValueError):
            study.replay(self.data, "jade", study.HERE / "fixtures" / "jade", trusted=1)
