"""The offline audit must never execute reviewed projects."""
from copy import deepcopy
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import study
from session import join


class TrialTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.cases, cls.targets, cls.manifest = study.inputs()
        cls.records = study.reviews()

    def test_offline_and_complete(self):
        with patch("subprocess.run", side_effect=AssertionError("executed code")), \
                patch("replay.urlopen", side_effect=AssertionError("attempted download")):
            result = study.audit()
        self.assertEqual(len(result), 28)
        self.assertTrue(all(set(item) == set(study.ARMS) for item in result.values()))
        self.assertEqual(sum(len(entry[phase]["packet"]["rows"]) for pair in self.records.values()
                             for entry in pair.values() for phase in ("first", "next")), 336)

    def test_no_implicit_execution(self):
        with self.assertRaises(ValueError):
            study.audit(trusted=True)
        with self.assertRaises(ValueError):
            study.observe_repairs(study.ROOT)
        with self.assertRaises(ValueError):
            study.audit(study.ROOT, trusted="yes")

    def test_proposals_and_citations_on_bundled_sources(self):
        for name, meta in self.cases.items():
            if meta["group"] != "fixture":
                continue
            r = study.source(study.ROOT / "fixtures", name, meta, self.manifest[name])
            for arm, entry in self.records[name].items():
                study.inspect(r, entry, arm, sources=True)
            edited = deepcopy(self.records[name]["tools"])
            edited["offers"][0]["digest"] = "edited"
            with self.assertRaisesRegex(ValueError, "suggestions"):
                study.inspect(r, edited, "tools", sources=True)

    def test_round_order_and_arm(self):
        for actions, arm in ((["brief", "next", "first", "submit"], "base"),
                             (["brief", "first", "next", "submit"], "tools"),
                             (["brief", "callers", "first", "next", "submit"], "base")):
            with self.assertRaises(ValueError):
                study.check_events([[a] for a in actions], arm)

    def test_measurements_and_decisions_bound_to_session(self):
        meta = self.cases["ash"]
        r = SimpleNamespace(pin=meta["pin"], intent=meta["intent"])
        entry = self.records["ash"]["base"]
        with self.assertRaises(ValueError):
            join(r, entry["next"]["packet"], entry["first"]["packet"])
        with self.assertRaises(ValueError):
            join(r, entry["first"]["packet"], self.records["birch"]["base"]["next"]["packet"])
        changed = deepcopy(entry)
        changed["response"]["measurement"] = "other"
        with self.assertRaisesRegex(ValueError, "another measurement"):
            study.inspect(r, changed, "base")

    def test_reject_wrong_fix_and_wrong_target(self):
        meta = self.cases["cedar"]
        review = SimpleNamespace(pin=meta["pin"], intent=meta["intent"])
        entry = self.records["cedar"]["base"]
        packet, decisions = study.inspect(review, entry, "base")
        probe = next(r["probe"] for r in packet["rows"] if r["comparison"] == "changed")
        judgment = dict(witness=[probe], regression=[], intended=[], note="test")
        bad = [dict(kind="unknown", reason="test")] * 6
        with self.assertRaisesRegex(ValueError, "qualify"):
            study.score(meta, self.targets["cedar"], entry, judgment, packet, decisions, bad)
        fixed = [r["before"] for r in packet["rows"]]
        with self.assertRaisesRegex(ValueError, "qualify"):
            study.score(meta, self.targets["ash"], entry, judgment, packet, decisions, fixed)

    def test_frozen_review_hashes(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "reviews").mkdir()
            study.write(root / "submissions.json", {"ash": study.digest(self.records["ash"])})
            study.write(root / "reviews" / "ash.json", {})
            with self.assertRaisesRegex(ValueError, "Submissions changed"):
                study.reviews(root)

    def test_paired_scores(self):
        summary = study.summarize(self.cases, self.targets, study.audit())
        bugs = summary["historical/regression"]
        self.assertEqual(bugs["paired"]["first"],
                         {"base_only":["fern"], "tools_only":["elm", "iris", "sage"]})
        self.assertEqual(bugs["paired"]["witness"], {"base_only":[], "tools_only":["elm"]})
        self.assertEqual([bugs[a]["regression"] for a in study.ARMS], [9, 9])
        self.assertEqual(summary["historical/intended"]["paired"]["alerts"]["base_only"], ["leaf"])
        for arm in study.ARMS:
            self.assertEqual(summary["fixture/regression"][arm]["regression"], 3)
            self.assertEqual(summary["fixture/regression"][arm]["intended"], 3)
