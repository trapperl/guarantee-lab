"""Offline evidence and comparator tests. No third-party imports or executions."""
from copy import deepcopy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from v27 import followup, memory, study
from v27.capture import plan, read, serialize
from v27.snapshots import HERE, VERSIONS, verify, write


def returned(value):
    return dict(kind="return", value=value)


class Memory(unittest.TestCase):
    def test_unknowns_and_disagreements(self):
        unknown = {"kind": "unknown", "reason": "Worker unavailable"}
        for pair in ([unknown, unknown], [returned(1)], [returned(1), returned(True)],
                     [returned("a"), returned("a ")], [returned(None), unknown]):
            self.assertIsNone(memory.stable(pair))
            self.assertEqual(memory.verify_claim(memory.stable(pair), None, "same"), "unresolved")
        self.assertEqual(memory.stable([returned(None)] * 2), returned(None))
        with self.assertRaises(ValueError):
            memory.verify_claim(returned(1), returned(1), "bug")

    def test_exact_boundaries(self):
        raised = dict(kind="raise", type="ValueError")
        for value in [returned(1.0), returned(True), returned("1"), raised]:
            self.assertEqual(memory.compare(returned(1), value), "changed")
        for bad in [returned(float("nan")), returned({1: 2}), returned((1,)),
                    dict(raised, type=""), dict(raised, extra=True)]:
            self.assertEqual(memory.compare(bad, bad), "unknown")
        self.assertEqual(memory.compare(raised, raised), "same")
        self.assertEqual(memory.compare(returned({"b": 2, "a": 1}),
                                        returned({"a": 1, "b": 2})), "same")

    def test_nonmatching_projection(self):
        src = plan()
        src["rows/flag"]["target"] = "single/flag"
        with self.assertRaises(ValueError):
            memory.validate(src)

    def test_pins_and_overwrite(self):
        with self.assertRaises(ValueError):
            verify(b"changed", "a" * 40)
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "record"
            write(dest, b"old")
            with self.assertRaises(FileExistsError):
                write(dest, b"new")
            self.assertEqual(dest.read_bytes(), b"old")


class Evidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = study.audit(HERE / "evidence")
        cls.original = cls.records[VERSIONS[0]]
        cls.latest = cls.records[VERSIONS[-1]]

    def test_report(self):
        with patch("v26.isolate.run", side_effect=AssertionError("unexpected execution")):
            report = study.summarize(self.records)
            self.assertEqual(memory.canonical(report), memory.canonical(read(HERE / "report.json")))
            for ver, record in self.records.items():
                self.assertEqual(json.loads(serialize(record)), record)
                self.assertEqual(report["versions"][ver]["repeatable"], 124)
            self.assertEqual(len(report["constructed"]["changed"]["contradicted"]), 15)
            self.assertEqual(len(report["forecasts"]["same"]["confirmed"]), 81)
            self.assertEqual(len(report["forecasts"]["changed"]["confirmed"]), 15)

    def test_retained_calls(self):
        for ver in VERSIONS[1:]:
            result = study.inspect(self.records, ver, followup.KEY, "same")
            self.assertEqual(result["before"], returned(11))
            self.assertEqual(result["after"], returned(12))
            self.assertEqual(result["verdict"], "contradicted")
        followup.check(read(followup.SAVED))

    def test_links_and_absorption(self):
        for key, observed, link in [
            ("centered/vowel", "changed", "matched"),
            ("single/vowel", "same", "matched"),
            ("csv_text/vowel", "same", "not_reached"),
            ("minimum/accent", "same", "other_input"),
        ]:
            result = study.inspect(self.records, VERSIONS[-1], key, "changed")
            self.assertEqual((result["observed"], result["link"]), (observed, link))

    def test_disagreeing_traces(self):
        for bad in ("observation", "hits", "matched"):
            row = deepcopy(self.latest["cases"]["centered/vowel"])
            if bad == "observation":
                row["traced"][1]["observation"] = returned("different")
            else:
                row["traced"][1]["trace"][bad] = 0
            self.assertEqual(memory.route(row), "unknown")

    def test_wrong_trace_endpoint(self):
        key = "grid/vowel"
        row = deepcopy(self.latest["cases"][key])
        for run in row["traced"]:
            run["trace"]["frames"][-1]["path"] = "elsewhere.py"
        with self.assertRaises(ValueError):
            study.validate_route(row, plan()[key], VERSIONS[-1])

    def test_different_arguments_and_missing_cases(self):
        altered = plan()
        altered["single/plain"]["call"]["args"] = ["changed"]
        with self.assertRaises(ValueError):
            memory.changes(altered, self.original, self.latest)
        with self.assertRaises(ValueError):
            memory.changes(plan(), self.original, dict(self.latest, cases={}))

    def test_rejected_setup_and_tampering(self):
        def load(path):
            if path.name == VERSIONS[-1] + ".json":
                return candidate
            return read(path)
        for kind in ("version", "baseline", "assertion", "setup"):
            candidate = deepcopy(self.latest)
            row = candidate["cases"]["centered/plain"]
            if kind == "version":
                candidate["context"]["version"] = VERSIONS[0]
            elif kind == "baseline":
                candidate["baseline"] = "wrong"
            elif kind == "assertion":
                row["assertion"]["verdict"] = "fail"
            else:
                row["plain"] = [dict(kind="raise", type="LookupError")] * 2
            with self.subTest(kind=kind), patch("v27.study.read", side_effect=load):
                with self.assertRaises(ValueError):
                    study.audit(HERE / "evidence")


if __name__ == "__main__":
    unittest.main()
