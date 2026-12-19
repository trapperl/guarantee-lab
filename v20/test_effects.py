"""Exercise per-probe judgments against real, isolated toy calls."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from discover import Review
from effects import assess, measure


class EffectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.before, cls.after = (Path(tmp.name) / s for s in ("before", "after"))
        for root in (cls.before, cls.after):
            root.mkdir()
            (root / "guide.md").write_text("An empty parcel costs zero.\n")
        (cls.before / "fees.py").write_text(
            "def charge(n):\n"
            "    if n < 0: raise ValueError\n"
            "    return n\n")
        (cls.after / "fees.py").write_text(
            "def charge(n):\n"
            "    if n < 0: return None\n"
            "    if n == 0: raise ValueError\n"
            "    if n == 3: return {n}\n"  # Unsupported output.
            "    if n == 4: return 3\n"
            "    return n\n")
        cls.review = Review(cls.before, cls.after, "Return None for negative parcel sizes")
        cls.calls = [dict(import_root=".", module="fees", function="charge", args=[n], kwargs={})
                     for n in (-1, 0, 2, 3, 4)]
        cls.request = dict(pin=cls.review.pin, probes=cls.calls)
        cls.packet = measure(cls.review, cls.request, trusted=True)
        cls.ref = dict(side="after", path="fees.py", start=2, end=2)
        cls.guide = dict(side="before", path="guide.md", start=1, end=1)
        cls.answers = [
            dict(probe=1, verdict="intended", reason="The negative case now returns None.",
                 evidence=[cls.ref]),
            dict(probe=2, verdict="regression", reason="An empty parcel no longer costs zero.",
                 evidence=[dict(cls.ref, start=3, end=3), cls.guide]),
            dict(probe=5, verdict="unresolved", reason="The policy does not mention discounts.",
                 evidence=[dict(cls.ref, start=5, end=5)]),
        ]

    def response(self, decisions=None):
        return dict(measurement=self.packet["measurement"],
                    decisions=deepcopy(self.answers if decisions is None else decisions))

    def test_mixed_results_keep_their_own_verdict(self):
        packet = json.loads(json.dumps(self.packet))
        self.assertEqual(packet["status"], "measured")
        self.assertEqual(packet["required"], [1, 2, 5])
        rows = packet["rows"]
        self.assertEqual([r["call"] for r in rows], self.calls)
        self.assertEqual([r["comparison"] for r in rows],
                         ["changed_from_exception", "changed", "same", "unknown", "changed"])
        self.assertEqual(rows[0]["before"], dict(kind="raise", type="ValueError"))
        self.assertEqual(rows[0]["after"], dict(kind="return", value=None))
        with patch("subprocess.run", side_effect=AssertionError("Assessment executed project code")):
            report = assess(self.review, packet, self.response(self.answers[::-1]))
        self.assertEqual([r["verdict"] for r in report["rows"]],
                         ["intended", "regression", "same", "unknown", "unresolved"])
        self.assertEqual(report["counts"], dict(intended=1, regression=1, same=1,
                                                unknown=1, unresolved=1))
        self.assertTrue(report["mixed"])
        self.assertTrue(report["needs_review"])
        self.assertEqual(report["rows"][1]["reason"], self.answers[1]["reason"])
        self.assertEqual(report["rows"][1]["evidence"][1]["path"], "guide.md")
        self.assertIn("excerpt_hash", report["rows"][1]["evidence"][1])
        self.assertIs(report["releaseAuthorized"], False)
        self.assertEqual(packet, self.packet)

    def test_validation_only_yields_no_judgable_measurements(self):
        with patch("subprocess.run", side_effect=AssertionError("Unexpected execution")):
            packet = measure(self.review, self.request)
        self.assertEqual(packet["status"], "not_executed")
        self.assertEqual(packet["rows"], [])
        with self.assertRaises(ValueError):
            assess(self.review, packet, dict(measurement=packet["measurement"], decisions=[]))

    def test_invalid_requests_stop_before_any_probe_runs(self):
        call = self.calls[0]
        with patch("subprocess.run", side_effect=AssertionError("Request ran before validation")):
            for trusted in ("false", 1, None):
                with self.subTest(trusted=trusted), self.assertRaises(ValueError):
                    measure(self.review, self.request, trusted=trusted)
            for probes in ([], [call, deepcopy(call)], [dict(call, args=[i]) for i in range(7)],
                           [call, dict(call, function="_private")]):
                with self.subTest(probes=probes), self.assertRaises(ValueError):
                    measure(self.review, dict(self.request, probes=probes), trusted=True)
            with self.assertRaises(ValueError):
                measure(self.review, dict(self.request, pin="stale"), trusted=True)

    def test_missing_duplicate_and_ineligible_decisions(self):
        first = self.answers[0]
        for decisions in (self.answers[:-1], [*self.answers, first],
                          [first, first, self.answers[2]], []):
            with self.subTest(decisions=decisions), self.assertRaises(ValueError):
                assess(self.review, self.packet, self.response(decisions))
        for probe in (3, 4, 6, 0, True, 1.0, "1"):
            decisions = self.response()
            decisions["decisions"][0]["probe"] = probe
            with self.subTest(probe=probe), self.assertRaises(ValueError):
                assess(self.review, self.packet, decisions)

    def test_automatic_rows_require_no_review(self):
        request = dict(self.request, probes=self.calls[2:4])
        packet = measure(self.review, request, trusted=True)
        report = assess(self.review, packet, dict(measurement=packet["measurement"], decisions=[]))
        self.assertEqual(report["counts"], dict(intended=0, regression=0, same=1,
                                                unknown=1, unresolved=0))
        self.assertFalse(report["mixed"])
        self.assertTrue(report["needs_review"])
        self.assertIs(report["releaseAuthorized"], False)

    def test_intended_only_still_cannot_authorize_release(self):
        request = dict(self.request, probes=self.calls[:1])
        packet = measure(self.review, request, trusted=True)
        response = dict(measurement=packet["measurement"], decisions=self.answers[:1])
        report = assess(self.review, packet, response)
        self.assertFalse(report["needs_review"])
        self.assertFalse(report["mixed"])
        self.assertIs(report["releaseAuthorized"], False)

    def test_each_change_requires_reason_and_evidence(self):
        bad = [dict(reason=" \n"), dict(verdict="same"), dict(verdict="unknown"),
               dict(evidence=[]), dict(evidence=[self.guide]), dict(evidence=[self.ref] * 7)]
        for edit in (dict(start=False), dict(end=99), dict(path="../fees.py"), dict(side="fix")):
            bad.append(dict(evidence=[dict(self.ref, **edit)]))
        for edit in bad:
            response = self.response()
            response["decisions"][0].update(edit)
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                assess(self.review, self.packet, response)

    def test_stale_response_context_and_measurement(self):
        with self.assertRaises(ValueError):
            assess(self.review, self.packet, dict(self.response(), measurement="stale"))
        other = Review(self.before, self.after, "Reject empty parcels")
        with self.assertRaises(ValueError):
            assess(other, self.packet, self.response())
        for edit in (dict(required=[]), dict(releaseAuthorized=True), dict(measurement="wrong")):
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                assess(self.review, dict(self.packet, **edit), self.response())
        for edit in (dict(probe=2), dict(comparison="same"), dict(call=self.calls[2]),
                     dict(after=dict(kind="return", value=12))):
            packet = deepcopy(self.packet)
            packet["rows"][0].update(edit)
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                assess(self.review, packet, self.response())

    def test_recheck_sources_even_if_review_object_is_reused(self):
        path = self.before / "guide.md"
        original = path.read_bytes()
        self.addCleanup(path.write_bytes, original)
        path.write_text("Old policy withdrawn.\n")
        with self.assertRaises(ValueError):
            assess(self.review, self.packet, self.response())
