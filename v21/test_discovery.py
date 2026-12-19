"""Follow the path from changed source to proposed and measured counterexamples."""
from copy import deepcopy
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parents[1] / "v18"
sys.path.insert(0, str(TOOLS))
from discover import Review, digest, dump
from discovery import challenge, select_probes, suggest
from effects import measure


def call(*args, **kwargs):
    return dict(import_root=".", module="seats", function="reserve", args=list(args), kwargs=kwargs)


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.roots = [self.base / s for s in ("before", "after")]
        self.intent = "Simplify the reservation check"
        for root, name, op in zip(self.roots, ("requested", "count"), ("<=", "<")):
            root.mkdir()
            (root / "seats.py").write_text(
                f"def reserve(remaining, {name}):\n    return {name} {op} remaining\n")

    def review(self):
        return Review(*self.roots, self.intent)

    def examples(self):
        for root in self.roots:
            (root / "test_seats.py").write_text(
                "from seats import reserve\nassert reserve(5, 3)\nassert not reserve(5, 7)\n")

    def test_source_only_proposals_are_citable_and_never_execute(self):
        self.examples()
        marker = self.base / "unexpected"
        for root in self.roots:
            with (root / "seats.py").open("a") as f:
                f.write(f"open({str(marker)!r}, 'w')\n")
        review = self.review()
        with patch("subprocess.run", side_effect=AssertionError("Executed project code")):
            proposal = suggest(review)
            self.assertEqual(proposal, suggest(review))
            self.assertEqual(proposal["status"], "proposed")
            self.assertIs(proposal["releaseAuthorized"], False)
            first = proposal["candidates"][0]
            self.assertEqual(first["call"], call(5, 3))
            self.assertEqual(review.excerpt(**first["source"])["lines"], ["assert reserve(5, 3)"])
            request = select_probes(review, proposal, [2, 1])
            self.assertEqual(request, dict(pin=review.pin, probes=[call(5, 7), call(5, 3)]))
            self.assertEqual(measure(review, request)["status"], "not_executed")
            request["probes"][1]["args"].clear()
            self.assertEqual(first["call"], call(5, 3))
        self.assertFalse(marker.exists())

    def test_no_invented_inputs_without_evidence(self):
        for root in self.roots:
            (root / "client.py").write_text("reserve(remaining(), 3)\n")
            (root / "guide.md").write_text("Use reserve(5, 2) to request seats.\n")
        proposal = suggest(self.review())
        self.assertEqual(proposal["status"], "no_candidates")
        self.assertEqual(proposal["candidates"], [])

    def test_seed_probes_find_original_keywords_and_equal_arguments(self):
        review = self.review()
        seed = dict(pin=review.pin, probes=[call(5, 3)])
        proposal = suggest(review, seed)
        self.assertEqual(proposal["seeds"], digest(seed["probes"]))
        rows = proposal["candidates"]
        self.assertTrue(all(r["parents"] == [1] and r["source"] is None for r in rows))
        calls = [r["call"] for r in rows]
        self.assertNotIn(call(5, 3), calls)
        self.assertEqual(len(calls), len(set(map(dump, calls))))
        targets = [call(remaining=5, requested=3), call(5, 5), call(3, 3)]
        request = select_probes(review, proposal, [calls.index(c)+1 for c in targets])
        packet = measure(review, request, trusted=True)
        self.assertEqual([r["comparison"] for r in packet["rows"]], ["changed"]*3)
        self.assertEqual(packet["rows"][0]["after"], dict(kind="raise", type="TypeError"))
        self.assertEqual(seed["probes"], [call(5, 3)])

    def test_mixed_keyword_and_positional_only_parameters(self):
        for root in self.roots:
            (root / "seats.py").write_text(
                "def reserve(remaining, /, *, requested=1):\n    return requested <= remaining\n")
        review = self.review()
        seed = dict(pin=review.pin, probes=[call(5, requested=3)])
        calls = [r["call"] for r in suggest(review, seed)["candidates"]]
        self.assertIn(call(5), calls)
        self.assertIn(call(5, requested=5), calls)
        self.assertIn(call(3, requested=3), calls)
        self.assertFalse(any("remaining" in c["kwargs"] for c in calls))

    def test_mutations_stay_valid_at_type_and_size_boundaries(self):
        review = self.review()
        cases = [(True, False), (False, True), (None, 0), (None, ""),
                 ("003", 3), ("x", ""), ([1, 2], [2, 1]), ({"a": 1}, {}),
                 (2**256 - 1, 2**256 - 2), (sys.float_info.max, math.nextafter(sys.float_info.max, 0))]
        for old, expected in cases:
            with self.subTest(old=old):
                seed = dict(pin=review.pin, probes=[call(old)])
                proposal = suggest(review, seed, limit=48)
                candidates = [r for r in proposal["candidates"] if r["call"]["args"]]
                self.assertIn(dump(call(expected)), [dump(r["call"]) for r in candidates])
                for row in candidates:
                    select_probes(review, proposal, [row["id"]])

    def test_limits_and_invalid_inputs(self):
        review = self.review()
        seed = dict(pin=review.pin, probes=[call(5, 3)])
        self.assertEqual(len(suggest(review, seed, limit=1)["candidates"]), 1)
        for limit in (0, 49, True, 1.0, "2", None):
            with self.subTest(limit=limit), self.assertRaises(ValueError):
                suggest(review, seed, limit=limit)
        for probes in ([], [call(1)]*2, [call(i) for i in range(7)], [call(float("inf"))],
                       [call(2**256)], [call("x"*32768)], [dict(call(), function="_private")]):
            with self.subTest(probe_count=len(probes)), self.assertRaises(ValueError):
                suggest(review, dict(seed, probes=probes))
        proposal = suggest(review, seed)
        for ids in ([], [True], [1.0], [0], [49], [1, 1], [1, 2, 3, 4, 5, 6, 7], "1"):
            with self.subTest(ids=ids), self.assertRaises(ValueError):
                select_probes(review, proposal, ids)

    def test_pins_tampering_and_stale_source(self):
        review = self.review()
        seed = dict(pin=review.pin, probes=[call(5, 3)])
        proposal = suggest(review, seed)
        other = Review(*self.roots, "A different intent")
        with self.assertRaises(ValueError):
            suggest(other, seed)
        with self.assertRaises(ValueError):
            select_probes(other, proposal, [1])
        tampered = deepcopy(proposal)
        tampered["candidates"][0]["call"] = call(4, 2)
        with self.assertRaises(ValueError):
            select_probes(review, tampered, [1])
        (self.roots[1] / "seats.py").write_text("def reserve(): pass\n")
        with self.assertRaises(ValueError):
            select_probes(review, proposal, [1])
        with self.assertRaises(ValueError):
            suggest(review)

    def test_challenge_bisects_distinct_stable_controls_and_binds_evidence(self):
        review = self.review()
        seed = dict(pin=review.pin, probes=[call(5, 1), call(5, 9)])
        packet = measure(review, seed, trusted=True)
        self.assertEqual([r["comparison"] for r in packet["rows"]], ["same", "same"])
        hypothesis = "Reservation outcomes are unchanged."
        with patch("subprocess.run", side_effect=AssertionError("Challenge ran code")):
            follow = challenge(review, packet, hypothesis, limit=1)
            self.assertEqual(follow["measurement"], packet["measurement"])
            self.assertEqual(follow["hypothesis"], hypothesis)
            self.assertEqual([q["probe"] for q in follow["questions"]], [1, 2])
            self.assertEqual(follow["candidates"][0]["parents"], [1, 2])
            self.assertIs(follow["releaseAuthorized"], False)
            request = select_probes(review, follow, [1])
            self.assertEqual(request["probes"], [call(5, 5)])
            with self.assertRaises(ValueError):
                select_probes(review, dict(follow, hypothesis="replaced"), [1])
            for bad in (None, True, "  ", "x"*1001):
                with self.subTest(hypothesis=bad), self.assertRaises(ValueError):
                    challenge(review, packet, bad)
            tampered = deepcopy(packet)
            tampered["rows"][0]["call"] = call(5, 2)
            for invalid in (tampered, dict(packet, measurement="stale"), measure(review, seed)):
                with self.assertRaises(ValueError):
                    challenge(review, invalid, hypothesis)
        self.assertEqual(measure(review, request, trusted=True)["required"], [1])

    def test_cli_round_trip_and_rejected_selection(self):
        self.examples()
        def cli(*args, error=False):
            result = subprocess.run(
                [sys.executable, "-B", TOOLS / "investigate.py", *self.roots,
                 "--intent", self.intent, *args], text=True, capture_output=True)
            self.assertEqual(result.returncode, 2 if error else 0, result.stderr)
            self.assertNotIn("Traceback", result.stderr)
            if not error:
                return json.loads(result.stdout)

        def save(name, obj):
            path = self.base / name
            path.write_text(json.dumps(obj))
            return path

        proposal = save("proposal.json", cli("suggest", "--limit", "2"))
        cli("select", proposal, "3", error=True)
        request = save("request.json", cli("select", proposal, "1", "2"))
        self.assertEqual(cli("measure", request)["status"], "not_executed")
        self.assertEqual(cli("suggest", request, "--limit", "1")["status"], "proposed")
        packet = save("packet.json", cli("measure", request, "--trust-code"))
        follow = cli("challenge", packet, "--hypothesis", "No effect", "--limit", "1")
        self.assertEqual(follow["candidates"][0]["call"], call(5, 5))

    def test_long_function_keeps_mutations_when_caller_lookup_is_unavailable(self):
        review = self.review()
        seed = dict(call(3), function="x" * 129)
        options = suggest(review, dict(pin=review.pin, probes=[seed]))
        self.assertEqual(options["candidates"][0]["call"]["args"], [0])

    def test_cli_can_read_its_own_large_selected_request(self):
        review = self.review()
        seed = dict(pin=review.pin, probes=[call("🌿" * 8000, 5)])
        proposal = suggest(review, seed)
        path = self.base / "suggestions.json"
        path.write_text(json.dumps(proposal))
        command = [sys.executable, "-B", TOOLS / "investigate.py", *self.roots, "--intent", self.intent]
        raw = subprocess.check_output([*command, "select", path, "1", "2", "3", "4", "5", "6"])
        self.assertGreater(len(raw), 262144)
        request = self.base / "request.json"
        request.write_bytes(raw)
        for action, expected in (("measure", "not_executed"), ("suggest", "proposed")):
            data = json.loads(subprocess.check_output([*command, action, request]))
            self.assertEqual(data["status"], expected)
