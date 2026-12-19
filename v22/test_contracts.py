"""Keep the stated goal and compatibility separate, even when both have evidence."""
from copy import deepcopy
from itertools import product
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parents[1] / "v18"
sys.path.insert(0, str(TOOLS))
from contracts import assess_contracts
from discover import Review, digest
from effects import measure

AXES = ("documentation", "goal", "compatibility")


def ref(side, path, start, end=None):
    return dict(side=side, path=path, start=start, end=start if end is None else end)


def judgment(label, reason, *evidence):
    return dict(label=label, reason=reason, evidence=list(evidence))


class ContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.home = Path(tmp.name)
        cls.marker = cls.home / "imported"
        cls.roots = [cls.home / side for side in ("before", "after")]
        before, after = cls.roots
        for root in cls.roots:
            root.mkdir()
            (root / "guide.md").write_text("delay(0) runs immediately.\n"
                                           "delay(-1) disables the timer.\n\n")
            (root / "test_timer.py").write_text("from timer import delay\nassert delay(0) == 5\n")
        header = f"open({str(cls.marker)!r}, 'w').close()\ndef delay(n):\n"
        (before / "timer.py").write_text(header +
            "    if n < 0: raise ValueError\n"
            "    return n or 5\n")
        (after / "timer.py").write_text(header +
            "    if n == -1: return None\n"
            "    if n == 3: return {n}\n"  # Unsupported observation.
            "    return n\n")
        cls.review = Review(before, after, "Run immediately for zero and disable the timer for -1")
        cls.calls = [dict(import_root=".", module="timer", function="delay", args=[n], kwargs={})
                     for n in (0, 1, -1, 3)]
        cls.request = dict(pin=cls.review.pin, probes=cls.calls)
        cls.packet = measure(cls.review, cls.request, trusted=True)
        cls.single = measure(cls.review, dict(cls.request, probes=cls.calls[:1]), trusted=True)
        cls.marker.unlink()
        cls.guide = ref("after", "guide.md", 1)
        cls.test_ref = ref("before", "test_timer.py", 1, 2)
        cls.change = ref("after", "timer.py", 5)
        cls.answers = [
            dict(probe=1,
                 documentation=judgment("current", "The guide promises no wait.", cls.guide),
                 goal=judgment("aligned", "Zero now passes through unchanged.", cls.change),
                 compatibility=judgment("break", "A test expects a five second wait.", cls.test_ref)),
            dict(probe=3,
                 documentation=judgment("current", "The guide allows -1.", ref("after", "guide.md", 2)),
                 goal=judgment("aligned", "The new branch disables the timer.", ref("after", "timer.py", 3)),
                 compatibility=judgment("unclear", "Callers could catch the previous error.",
                                        ref("before", "timer.py", 3))),
        ]

    def response(self, single=False):
        packet = self.single if single else self.packet
        return dict(measurement=packet["measurement"],
                    decisions=deepcopy(self.answers[:1] if single else self.answers))

    def test_mixed_probes_preserve_observations_and_resolve_each_citation(self):
        packet = deepcopy(self.packet)
        response = self.response()
        response["decisions"].reverse()
        original = deepcopy(response)
        self.assertEqual(packet["required"], [1, 3])
        with patch("subprocess.run", side_effect=AssertionError("Unexpected execution")):
            report = assess_contracts(self.review, packet, response)
        self.assertFalse(self.marker.exists())
        self.assertEqual(report["version"], "0.22")
        self.assertEqual(report["pin"], self.review.pin)
        self.assertEqual(report["intent"], self.review.intent)
        self.assertEqual(report["measurement"], packet["measurement"])
        self.assertEqual(report["tensions"], [1])
        self.assertIs(report["releaseAuthorized"], False)
        self.assertIs(report["needs_review"], True)
        rows = report["rows"]
        self.assertEqual([row["comparison"] for row in rows],
                         ["changed", "same", "changed_from_exception", "unknown"])
        self.assertEqual([row["tension"] for row in rows], [True, False, False, False])
        self.assertEqual([row["needs_review"] for row in rows], [True, False, True, True])
        for row, source in zip(rows, packet["rows"]):
            self.assertEqual({k: row[k] for k in source}, source)
        for row in (rows[1], rows[3]):
            for axis in AXES:
                self.assertIsNone(row[axis])
        for decision in self.answers:
            row = rows[decision["probe"] - 1]
            for axis in AXES:
                actual, expected = row[axis], decision[axis]
                for field in ("label", "reason"):
                    self.assertEqual(actual[field], expected[field])
                for citation, source in zip(actual["evidence"], expected["evidence"], strict=True):
                    excerpt = self.review.excerpt(**source)
                    lines = excerpt.pop("lines")
                    self.assertEqual(citation, dict(excerpt, excerpt_hash=digest(lines)))
        self.assertEqual(packet, self.packet)
        self.assertEqual(response, original)

    def test_review_and_tension_for_every_label_combination(self):
        combinations = product(("prior", "current", "conflict", "silent"),
                               ("aligned", "contrary", "unclear"), ("break", "no_break", "unclear"))
        for doc, goal, compatibility in combinations:
            with self.subTest(documentation=doc, goal=goal, compatibility=compatibility):
                response = self.response(single=True)
                decision = response["decisions"][0]
                for axis, label in zip(AXES, (doc, goal, compatibility)):
                    decision[axis]["label"] = label
                if doc == "conflict":
                    decision["documentation"]["evidence"].append(self.test_ref)
                report = assess_contracts(self.review, self.single, response)
                row = report["rows"][0]
                clear = doc in ("current", "silent") and goal == "aligned" and compatibility == "no_break"
                self.assertIs(row["tension"], goal == "aligned" and compatibility == "break")
                self.assertIs(row["needs_review"], not clear)
                self.assertIs(report["needs_review"], not clear)
                self.assertIs(report["releaseAuthorized"], False)

    def test_same_and_unknown_alone_need_no_decisions(self):
        for index, needs_review in ((1, False), (3, True)):
            with self.subTest(needs_review=needs_review):
                request = dict(self.request, probes=[self.calls[index]])
                packet = measure(self.review, request, trusted=True)
                self.marker.unlink()
                response = dict(measurement=packet["measurement"], decisions=[])
                report = assess_contracts(self.review, packet, response)
                self.assertIs(report["needs_review"], needs_review)
                self.assertIs(report["releaseAuthorized"], False)

    def test_exactly_one_decision_per_changed_probe(self):
        first, third = self.answers
        for decisions in (None, [], [first], [third, third], [first, third, first],
                          [first, None], [dict(first, needs_review=False), third]):
            with self.subTest(decisions=decisions), self.assertRaises(ValueError):
                assess_contracts(self.review, self.packet, dict(self.response(), decisions=decisions))
        for probe in (True, 1.0, "1", 0, 2, 4, 5):
            response = self.response()
            response["decisions"][0]["probe"] = probe
            with self.subTest(probe=probe), self.assertRaises(ValueError):
                assess_contracts(self.review, self.packet, response)

    def test_all_axes_require_a_label_reason_and_citations(self):
        invalid = [dict(label="intended"), dict(label=[]), dict(reason=" \n"), dict(reason=1),
                   dict(reason="x"*1501), dict(evidence=None), dict(evidence=[]), dict(extra=True)]
        for axis in AXES:
            response = self.response(single=True)
            decision = response["decisions"][0]
            original = decision.pop(axis)
            with self.subTest(missing=axis), self.assertRaises(ValueError):
                assess_contracts(self.review, self.single, response)
            for edit in [*invalid, dict(evidence=original["evidence"] * 2)]:
                decision[axis] = dict(original, **edit)
                with self.subTest(axis=axis, edit=edit), self.assertRaises(ValueError):
                    assess_contracts(self.review, self.single, response)
            refs = [ref(side, "timer.py", line) for side in ("after", "before") for line in (2, 3, 4)]
            decision[axis] = dict(original, reason="x"*1500, evidence=refs)
            report = assess_contracts(self.review, self.single, response)
            self.assertEqual(len(report["rows"][0][axis]["evidence"]), 6)
            refs.append(self.guide)
            with self.subTest(too_many=axis), self.assertRaises(ValueError):
                assess_contracts(self.review, self.single, response)

    def test_axis_specific_evidence_cannot_be_borrowed_from_another_axis(self):
        invalid = [
            ("documentation", dict(label="silent", evidence=[])),
            ("documentation", dict(label="conflict", evidence=[self.guide])),
            ("documentation", dict(label="conflict", evidence=[self.guide, deepcopy(self.guide)])),
            ("goal", dict(evidence=[self.guide, self.test_ref])),
            ("compatibility", dict(evidence=[self.change, self.guide])),
        ]
        for axis, edit in invalid:
            response = self.response()
            response["decisions"][0][axis].update(edit)
            with self.subTest(axis=axis, edit=edit), self.assertRaises(ValueError):
                assess_contracts(self.review, self.packet, response)

    def test_each_citation_must_be_a_real_nonempty_snapshot_range(self):
        for axis in AXES:
            for edit in (dict(start=True), dict(end=99), dict(start=3, end=2), dict(side="fix"),
                         dict(path="../after/guide.md"), dict(path="missing.md"), dict(excerpt="forged"),
                         dict(excerpt_hash="forged"), dict(start=3, end=3)):
                response = self.response()
                response["decisions"][0][axis]["evidence"].append(dict(self.guide, **edit))
                with self.subTest(axis=axis, edit=edit), self.assertRaises(ValueError):
                    assess_contracts(self.review, self.packet, response)

    def test_validation_only_stale_and_forged_inputs_are_rejected(self):
        dry = measure(self.review, self.request)
        with self.assertRaises(ValueError):
            assess_contracts(self.review, dry, dict(measurement=dry["measurement"], decisions=[]))
        other = Review(*self.roots, "Keep five seconds as the default")
        with self.assertRaises(ValueError):
            assess_contracts(other, self.packet, self.response())
        for edit in (dict(measurement=self.single["measurement"]), dict(releaseAuthorized=True)):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                assess_contracts(self.review, self.packet, dict(self.response(), **edit))
        forged = deepcopy(self.packet)
        forged["rows"][0]["after"]["value"] = 99
        for packet in (forged, dict(self.packet, releaseAuthorized=True), dict(self.packet, required=[])):
            with self.assertRaises(ValueError):
                assess_contracts(self.review, packet, self.response())
        # Even a recomputed hash cannot make an inconsistent packet valid.
        for edit in (dict(comparison="same"), dict(probe=True), dict(after={"kind": "return"}),
                     dict(call=self.calls[1])):
            packet = deepcopy(self.packet)
            packet["rows"][0].update(edit)
            packet["measurement"] = digest({k: v for k, v in packet.items() if k != "measurement"})
            response = dict(self.response(), measurement=packet["measurement"])
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                assess_contracts(self.review, packet, response)

    def test_reused_review_detects_drift_in_unchanged_evidence(self):
        path = self.roots[1] / "guide.md"
        self.addCleanup(path.write_bytes, path.read_bytes())
        path.write_text("Zero now waits five seconds.\n")
        with self.assertRaises(ValueError):
            assess_contracts(self.review, self.packet, self.response())

    def test_cli_contracts_and_assessment_do_not_execute_code(self):
        def cli(*args, error=False):
            result = subprocess.run([sys.executable, "-B", TOOLS / "investigate.py", *self.roots,
                                     "--intent", self.review.intent, *args], text=True, capture_output=True)
            self.assertEqual(result.returncode, 2 if error else 0, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
            self.assertFalse(self.marker.exists())
            if not error:
                return json.loads(result.stdout)

        packet, response = self.home / "packet.json", self.home / "response.json"
        packet.write_text(json.dumps(self.packet))
        response.write_text(json.dumps(self.response()))
        leads = cli("contracts", packet, "--limit", "3")
        self.assertEqual(leads["measurement"], self.packet["measurement"])
        self.assertIs(leads["releaseAuthorized"], False)
        self.assertEqual([item["probe"] for item in leads["items"]], [1, 3])
        for item in leads["items"]:
            self.assertTrue(1 <= len(item["leads"]) <= 3)
        self.assertEqual(cli("assess-contracts", packet, response),
                         assess_contracts(self.review, self.packet, self.response()))
        cli("contracts", packet, "--limit", "0", error=True)
        # Ignoring the first occurrence would leave an otherwise valid response.
        response.write_text('{"measurement":"discarded",' + json.dumps(self.response())[1:])
        cli("assess-contracts", packet, response, error=True)
        response.write_text(json.dumps(self.response()))
        packet.write_text(json.dumps(dict(self.packet, required=[])))
        cli("contracts", packet, error=True)
        cli("assess-contracts", packet, response, error=True)


if __name__ == "__main__":
    unittest.main()
